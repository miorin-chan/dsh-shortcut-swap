# 交换快捷键维护说明

- [产品设计](../DESIGN.md)：本地配对、按需交换体验、边界与成功标准。
- [英文用户说明](../README.md)与[中文用户说明](../README.zh.md)：安装入口与使用方式。

## 换键机制与入口

插件注入 `shortcuts`、`locale` 和 `slots` 服务。
[pairs.ts](../src/client/pairs.ts) 通过 `@miorin/dsh-client-preferences/storage` 管理本地偏好，
键为 `@miorin/dsh-shortcut-swap/pairs.v1`，值为两个命令 ID 组成的数组列表。
新键不存在时，读取同一来源的旧键 `@miorin/dsh-sidebar-shortcut-swap/pairs.v1`，下次编辑仅保存到新键。
两个键均未配置时显示左右侧栏示例。任一键存有空列表时保留空列表，新键优先。
启停时不写入偏好和快捷键。

两个原生插槽共用配对列表和进行中的交换请求，实时订阅 `shortcuts.config` 与 `shortcuts.catalog` 显示当前键位。
详情页的命令候选仅取自可编辑目录，交换前重新查找命令并使用宿主返回的 ID，忽略固定操作和已卸载的命令。

- 插件详情页：`plugins.bundle.config`（键为 `@miorin/dsh-shortcut-swap`，仅 `view === 'page'` 渲染），
  使用 `@miorin/dsh-plugin-knobs-ui` 与 `@deepseek-ai/dsh-client-ui-primitives` 遵循工作区设置面板样式规范。
- 通用设置交互分组：`settings.general.group.interaction.item`（`id: 'dsh-shortcut-swap'`，`order: 25`），
  紧接原生「快捷键」行（`order: 20`）下方，沿用通用设置卡片行排版、分隔线与按钮样式。

点击交换按钮时，[swap.ts](../src/client/swap.ts) 读取点击瞬间的实时绑定与配置档覆盖状态：

- 两侧均已绑定且不同：先清空第一条命令，再把原键位写入第二条命令，最后把第二条的原键位写入第一条（3 步）。
- 一侧已绑定、另一侧未绑定：先清空已绑定一侧，再写入另一侧（2 步）。
- 命令缺失、两侧均未绑定、相同、存在冲突或配置未就绪、不可读：禁用按钮并显示原因，零写入。
- 首步遇到无关修订号变更且两侧绑定与覆盖态均未变化时，仅按最新修订重试一次；若任一侧已被外部改动则中止并提示重核。
- 后续步骤失败或插件卸载时，按逆序仅回退本轮已改动且未被外部并发覆盖的命令，
  依据点击前的覆盖态精确选择 `set`（恢复原自定义覆盖）或 `reset`（恢复默认继承）。

`atlas/settings.json` 提供只读 `detail` 声明，使独立 Atlas Profile 可直接跳转到本插件详情页。

## 验证

运行 `pnpm install --frozen-lockfile`、`pnpm test` 和 `pnpm run check`。
从工作区根运行 `node tools/new-dsh-plugin/cli.mts --check plugins/dsh-shortcut-swap`。
运行 `node tools/dsh-verify-web.mts dsh-shortcut-swap`，
由[实机脚本](../scripts/verify-web.mts)在一次性 profile 中验证增删配对、真实交换、启停、键盘操作与窄屏布局。
详情图通过[截图场景](../scripts/shots.mts)生成。
升级后还要核对以下行为：

1. 启用插件零写入，插件详情页与「设置 → 通用设置」交互分组均可见实时键帽与交换按钮。
2. 添加多个配对，点击一次只互换当前组，再点一次换回；在原生「快捷键」中自定义其中一项后，点击仍互换最新实时键位。
3. 一侧清空时点击可把另一侧键位移过去，再点一次移回；两侧均清空或存在冲突时按钮禁用。
4. 停用插件后两处按钮消失，已保存的原生快捷键保持不变。
