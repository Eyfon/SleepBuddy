<p align="center">
  <img width="100%" src="docs/assets/sleepbuddy-night.svg" alt="SleepBuddy — Sleep is all you need.">
</p>

<p align="center"><strong>我负责干活，你负责睡觉。</strong></p>

# SleepBuddy

[English](README.md) | 中文

`1.0.0-beta.1`　 ·　 [Issues](https://github.com/Eyfon/SleepBuddy/issues)　 ·　 [MIT](LICENSE)

SleepBuddy 是一个开源 AI 助手，适合交给它一件需要反复处理的事。选好工作区，告诉它要交付什么、可以用多久。回来时，先看完成清单，再直接打开成果。

## 从睡前到清晨

明早要开新品会，手里还有一整文件夹没读完的访谈记录。你可以这样交代。

> 读完工作区里的调研资料，比较几款睡眠灯，写一份新品提案并导出 PDF。竞品对照表单独存成表格，查不到的价格留空并标明。

<table>
  <tr>
    <td width="27%" align="center"><strong>23:58</strong><br>选定工作时长</td>
    <td width="73%" align="center"><strong>07:54</strong><br>查看清单与交付文件</td>
  </tr>
  <tr>
    <td align="center"><img width="100%" src="docs/assets/sleepbuddy-mode.png" alt="选定工作时长"></td>
    <td align="center"><img width="100%" src="docs/assets/sleepbuddy-recap.png" alt="查看清单与交付文件"></td>
  </tr>
</table>

<sub>界面截图使用演示数据，耗时和文件仅用于说明这一任务。</sub>

点输入框旁的月亮，选好时长再发送。可选 **15 分钟到 24 小时**，每次调整 15 分钟。运行中可以暂停、调整时长或结束。任务完成后会提前收尾，遇到权限确认可能停下来等你。每次最多自动执行 **512 轮**。

> **人可以睡，电脑要保持唤醒，后台也要开着。** 长任务可能产生模型费用。第一次建议选一个单独的工作目录，用 15 分钟的小任务试跑。

## 从源码启动

准备 Git 2.26 以上版本，Node.js 选用 `24.22.3` 及更新的 24.x，或 `26.13.1` 及以上。仓库锁定 pnpm `11.28.5`。Linux 需要 C 编译器和 libc 头文件。构建电脑操作组件时，Windows 需要 .NET 10 SDK，macOS 需要 Swift 6 和 Python 3。其他配置见[开发指南](docs/development.zh.md)。

```sh
git clone https://github.com/Eyfon/SleepBuddy.git
cd SleepBuddy
pnpm install
pnpm run build
pnpm dsh web
```

使用终端输出的本机登录链接打开网页端，链接里可能带有令牌，请勿转发。按界面提示登录自己的 DeepSeek 账号或配置自己的 API Key。想打开桌面开发版，可以运行 `pnpm run dev:desktop`。

这是源码版。为兼容上游工具链，命令名仍是 `dsh`，内部包名也沿用上游命名。开发前可以先看[桌面端说明](apps/desktop/README.zh.md)和[项目架构](docs/architecture.zh.md)。

## 这周做了多少事？

在左栏「自动化任务」下打开 **工作统计**，切换今天、近 7 天或近 30 天。系统会根据会话记录自动归类，统计活跃会话、消息、完成任务和大睡次数。省下的时间是估算值，你也可以把它读成几次午觉、几个整觉。

<p align="center">
  <img width="100%" src="docs/assets/sleepbuddy-stats.png" alt="工作统计示例，数据为模拟生成">
  <br><sub>工作统计示例，数据为模拟生成</sub>
</p>

## 连接器与本机数据

- **七个连接器默认关闭。** 钉钉、飞书、Linear、Notion、腾讯文档、腾讯会议和企业微信按需开启，并使用自己的账号授权。Windows x64 构建时会准备配套工具，其他平台可能还需额外下载。
- **独立数据目录。** 默认使用 `~/.sleepbuddy` 和 `~/.sleepbuddy/agents`。如果以前配置过 `DSH_HOME` 或 `DSH_AGENTS_HOME`，请先检查它们指向哪里，这些设置会覆盖默认目录。不要把用户目录、浏览器数据或凭据提交到 Git。
- **模型访问。** 使用在线模型时，提示词、相关文件内容和工具输出可能发给所选服务商。无人值守前，请确认工作区范围和权限。

## 致谢与许可

SleepBuddy 是基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 开发的独立社区项目。感谢上游作者和每一位贡献者。

[MIT License](LICENSE)　·　[Third-party notices](THIRD_PARTY_NOTICES.md)
