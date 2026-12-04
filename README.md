# 星图测绘员 · Starlight Cartographer

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/SphinxELrey/makefun-space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/SphinxELrey/makefun-space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

一艘小飞船，一张未测绘的星图，和一箱永远不够用的燃料。

你是「测绘者号」的领航员，奉命测绘曙光站之外的未知星域。驾驶飞船穿过小行星带，扫描每一颗行星，采集稀有矿物，把发现带回母港结算。越远的地方奖励越好——但燃料只够你算好回程的油。

## 玩法

- **推进**：WASD / 方向键推进（耗燃料，滑行免费，带漂移惯性）
- **设航线**：鼠标点选行星，显示距离与燃料估算
- **扫描**：靠近行星按 E 扫描，发现进日志；再按 E 登陆采集
- **燃料是核心资源**：每条航线都要算够不够回程或到下一个加油点
- **风险回报**：深入小行星带收益高，但撞击会损伤船体
- **补给**：曙光站免费加油修船；深空补给浮标 120 分加满一次
- **返航**：回曙光站按 R 结算，货物入库才算分；燃料耗尽漂流、船体归零都会丢货
- **接合同**：停靠曙光站按 T 接合同（送货/测绘/采集），完成拿奖励

## 系统

- 燃料管理、船体损伤与修理、扫描与发现日志、距离梯度奖励
- 12 颗风格各异的行星（环带巨行星、熔岩星、冰原星、古代遗迹……）与一个神秘信号源
- 航行日倒计时：30 天补给窗口
- **合同任务链**：停靠曙光站按 T 接合同——送货（飞到指定行星按 E 交货）、测绘（扫描两颗指定行星）、采集（采下指定资源带回站结算），完成拿 300–500 分奖励，立刻开出下一份；合同面板常驻 HUD，目标行星有金色标记
- **随机事件**：从第 4 天起每隔几天触发——太阳风暴（预警 4 秒，10 秒内推进耗油翻倍、扫描仪失效、整片天染红）、求救信号（信标亮在星图上，靠近按 E 救援 +150 分/+25 燃料）、海盗伏击（海盗船追击 12 秒，被撞损船体丢货，躲回港口可甩掉）
- **飞船改装**：停靠曙光站按 1 大油箱 300 分（油箱 100→150）、2 高级扫描仪 250 分（射程 190→300、每次扫描只耗 1 燃料）、3 能量护盾 400 分（挡一次撞击，回站充能，充能时船外有青色光环）
- **辐射带**：外环紫色环带（半径 3600–4500，幽光/烬土/先民方碑在内），带内船体 -1.2/秒，但扫描与采集收益 +50%
- **手感升级（v4）**：推进曲线起步 1.55 倍推力、0.7 秒滑向稳态，松键后滑行阻尼 0.85、两秒多滑停；尾焰长度、轰鸣音量、速度线都跟推进强度走；撞击/采集/扫描/合同完成分级震屏（轻擦 4 px、重撞 11 px）+ 粒子爆点 + 红闪/金闪；WebAudio 合成新音效——推进轰鸣随推力起伏、扫描成功音、采集叮咚、合同完成琶音、撞击闷响、风暴警笛，M 键静音；手机触屏左下方向键按住连续推进、松开即停（多指同按、防粘住），右下 E / R 大按钮带按下态
- v2 画面升级：12 张照片级行星贴图（自上而下的写实太空摄影）、星云视差背景、精修飞船贴图、加色辉光尾焰粒子、行星昼夜明暗与辉光——素材都在 `game/assets/`，运行时零网络请求；HUD、粒子与小地图仍由代码绘制

## 运行

用任意静态服务器打开 `game/`，例如：

```sh
cd game && python3 -m http.server 8080
```

然后访问 `http://localhost:8080/`。离线可玩，无网络请求。

## 比赛

参赛：[make.fun 太空探索游戏赏金](https://make.fun/c/best-space-exploration-game-20261204-1200)

喜欢这个游戏？用推荐码支持我：[https://make.fun/?ref=71s0vnnx](https://make.fun/?ref=71s0vnnx)

## 许可

MIT — 见 [LICENSE](LICENSE)。
