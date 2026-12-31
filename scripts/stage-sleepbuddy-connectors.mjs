/** Prepare Windows x64 connector resources during the SleepBuddy build, never on first enable. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, renameSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { DWS_RELEASE, unpackSkills } from '../packages/connector/dingtalk/src/release.ts'
import { digestFiles, readArchive, writeFiles } from '../packages/connector/upstream-skills/src/archive.ts'
import { WECOM_SKILLS } from '../packages/connector/wecom/src/skills.ts'
import { TMEET_SKILLS } from '../packages/connector/tencent-meeting/src/skills.ts'

const root = resolve(import.meta.dirname, '../packages/connector')
const cache = resolve(process.env.SLEEPBUDDY_ASSET_CACHE ?? join(root, '../../node_modules/.cache/sleepbuddy-connectors'))
const { unzipSync } = createRequire(join(root, 'dingtalk/package.json'))('fflate')
const platform = 'win32-x64'

function archive(name, url) {
  const file = join(cache, name)
  if (!existsSync(file)) {
    const temp = file + '.part'
    execFileSync('curl.exe', ['-fsSL', '--proto', '=https', '--proto-redir', '=https', '--retry', '3', '--max-time', '300', '-o', temp, url])
    renameSync(temp, file)
  }
  return file
}

function verifiedZip(asset, base) {
  const data = readFileSync(archive(asset.name, base + '/' + asset.name))
  if (createHash('sha256').update(data).digest('hex') !== asset.sha256) throw Error('Invalid connector archive: ' + asset.name)
  return data
}

function executable(data, name, out) {
  const binary = unzipSync(data, { filter: file => file.name === name })[name]
  if (!binary?.length) throw Error('Missing executable: ' + name)
  writeFileSync(join(out, name), binary, { mode: 0o755 })
}

async function stage(id, prepare) {
  const dir = join(root, id)
  const target = join(dir, 'offline', platform)
  mkdirSync(join(dir, 'offline'), { recursive: true })
  const temp = mkdtempSync(join(dir, 'offline', '.prepare-'))
  try {
    await prepare(temp)
    rmSync(target, { recursive: true, force: true })
    renameSync(temp, target)
    console.log('SleepBuddy bundled ' + id)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

mkdirSync(cache, { recursive: true })
await stage('feishu', out => {
  const cli = join(root, 'feishu/node_modules/@larksuite/cli')
  const { version } = JSON.parse(readFileSync(join(cli, 'package.json'), 'utf8'))
  const name = 'lark-cli-' + version + '-windows-amd64.zip'
  const sha256 = readFileSync(join(cli, 'checksums.txt'), 'utf8').split(/\r?\n/u).find(line => line.endsWith('  ' + name))?.slice(0, 64)
  if (!sha256) throw Error('Missing pinned checksum for ' + name)
  executable(verifiedZip({ name, sha256 }, 'https://github.com/larksuite/cli/releases/download/v' + version), 'lark-cli.exe', out)
  copyFileSync(join(cli, 'LICENSE'), join(out, 'LICENSE'))
})
await stage('dingtalk', async out => {
  const base = 'https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli/releases/download/v' + DWS_RELEASE.version
  executable(verifiedZip(DWS_RELEASE.archives[platform], base), 'dws.exe', out)
  await unpackSkills(verifiedZip(DWS_RELEASE.skills, base), join(out, 'guides'))
})
for (const [id, set] of [['wecom', WECOM_SKILLS], ['tencent-meeting', TMEET_SKILLS]]) {
  await stage(id, async out => {
    const file = archive(set.commit, 'https://codeload.github.com/' + set.repository + '/tar.gz/' + set.commit)
    const files = await readArchive(createReadStream(file), set, set.bytes)
    if (digestFiles(files) !== set.sha256) throw Error('Invalid guides for ' + id)
    await writeFiles(files, out)
  })
}
