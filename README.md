<p align="center">
  <img width="100%" src="docs/assets/sleepbuddy-night.svg" alt="SleepBuddy — Sleep is all you need.">
</p>

<p align="center"><strong>我负责干活，你负责睡觉。</strong></p>

# SleepBuddy

English | [中文](README.zh.md)

`1.0.0-beta.1`　 ·　 [Issues](https://github.com/Eyfon/SleepBuddy/issues)　 ·　 [MIT](LICENSE)

SleepBuddy is an open-source AI assistant for work that takes more than one turn. Give it a goal, a folder and a time budget. Come back to a short list of what got done and the files you can open.

## One night with SleepBuddy

Imagine you have a folder of interview notes and a product meeting in the morning.

> Read the research in this workspace. Compare the bedside lamps, draft a short product proposal, and export a PDF. Save the comparison as a spreadsheet. Flag any missing prices.

<table>
  <tr>
    <td width="27%" align="center"><strong>23:58</strong><br>Choose a duration</td>
    <td width="73%" align="center"><strong>07:54</strong><br>Open your files</td>
  </tr>
  <tr>
    <td align="center"><img width="100%" src="docs/assets/sleepbuddy-mode.png" alt="Choose a duration"></td>
    <td align="center"><img width="100%" src="docs/assets/sleepbuddy-recap.png" alt="Open your files"></td>
  </tr>
</table>

<sub>Product screenshots use sample data. The time and outputs illustrate one possible run.</sub>

Click the moon beside the message box, choose **15 minutes to 24 hours** in 15-minute steps, then send your request. You can pause, extend or stop a run. The time is a budget. SleepBuddy can finish early, wait for permission, or stop at the **512-round limit**.

> **Keep your computer awake and the host running.** A sleeping computer pauses the work. Long runs may incur model fees. Start with a small workspace and the least access you need.

## Run from source

Use Git 2.26+, Node.js `24.22.3` or later in the 24.x line, or `26.13.1` and above. The repository pins pnpm `11.28.5`. Install a C compiler and libc headers on Linux. For Computer Use, Windows builds need the .NET 10 SDK. On macOS install Swift 6 and Python 3. See the [build guide](docs/development.md) for other configurations.

```sh
git clone https://github.com/Eyfon/SleepBuddy.git
cd SleepBuddy
pnpm install
pnpm run build
pnpm dsh web
```

Follow the local login link printed by the terminal. Keep that link private. Sign in to your own DeepSeek account or configure your own API key in the app. For the Electron development window, run `pnpm run dev:desktop`.

This source release keeps the upstream command `dsh` and package names for compatibility. See [Desktop development](apps/desktop/README.md) for setup and [the architecture guide](docs/architecture.md) for an overview.

## Where did the week go?

Open **Work stats** below Automations. Switch between today, 7 days and 30 days to see chats, messages, completed work and Sleep Mode runs. The host infers task categories and completions from session events. Time saved is an estimate, expressed in naps or nights of sleep.

<p align="center">
  <img width="100%" src="docs/assets/sleepbuddy-stats.png" alt="Example week with simulated activity">
  <br><sub>Example week with simulated activity</sub>
</p>

## Connections and local data

- **Seven optional connections.** DingTalk, Feishu, Linear, Notion, Tencent Docs, Tencent Meeting and WeCom start disabled. Enable only what you need and authorize it with your own account. Windows x64 builds prepare the companion tools during the build. Other platforms may require additional downloads.
- **Separate profiles.** By default, SleepBuddy uses `~/.sleepbuddy` and `~/.sleepbuddy/agents`. Existing `DSH_HOME` or `DSH_AGENTS_HOME` settings override those defaults. Check these variables before switching between installations. Keep profiles, browser data and credentials out of Git.
- **Model access.** Requests can send prompts, relevant file content and tool output to the configured provider. Review the workspace and permissions before an unattended run.

## Credits and license

Built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). SleepBuddy is an independent community project. Thanks to the upstream authors and contributors.

[MIT License](LICENSE)　·　[Third-party notices](THIRD_PARTY_NOTICES.md)
