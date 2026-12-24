# TSP Lab · 旅行商问题智能优化实验

同一张地图，四种搜索方法。项目把模拟退火（SA）、遗传算法（GA）、蚁群算法（ACO）和离散粒子群（PSO）放在同一套 Python 实验中，比较路线长度、稳定性、搜索开销和局部优化的收益。

**[阅读实验报告](REPORT.md)** · [离线交互报告](results/index.html) · [逐次数据](results/runs.csv) · [参数对照](results/sweeps.csv)

![原地图上四种算法各自找到的最佳原始路线](results/routes.svg)

上图展示城市种子 24341 上每种算法在 10 次运行中找到的最短路线。表格以平均值为主，包含每次 20,000 次候选评估的全部结果。距离越小越好。

| 方法 | 平均距离 | 样本标准差 | 最佳距离 | 平均耗时（ms） | 追加 2-opt 后均值 |
| --- | ---: | ---: | ---: | ---: | ---: |
| ACO 蚁群 | 5443.74 | 12.63 | 5439.75 | 391.58 | 5439.57 |
| SA 模拟退火 | 5714.06 | 213.10 | 5477.35 | 34.25 | 5714.06 |
| GA 遗传 | 6078.38 | 215.47 | 5685.42 | 152.96 | 5802.26 |
| PSO 离散粒子群 | 6417.74 | 390.54 | 6045.77 | 224.15 | 5843.84 |

在本次测试的三张地图中，ACO 的原始平均距离均最短，SA 的平均搜索时间均最低。简单的最近邻加 2-opt 在其中两张地图上也很有竞争力。[完整结果与适用范围](REPORT.md)

## 快速开始

已有结果可以直接下载并在浏览器打开 [index.html](results/index.html)。页面包含全部数据，无需网络或本地服务器。切换城市种子、算法和运行记录即可查看路线与收敛过程。参数实验显示在第一张地图下。

重新运行需要 Python 3.10+ 和 NumPy。建议使用独立虚拟环境。在项目根目录执行以下命令。

```bash
python -m pip install -r requirements.txt
python -m tsp_lab --budget 2000 --repeats 2
```

运行后打开 `runs/latest/index.html`。默认输出与仓库中保存的正式实验分开。重复使用同一路径会覆盖该目录下同名输出文件。

### 复现正式实验

```bash
python -m tsp_lab --instances 24341 24342 24343 --cities 50 --budget 20000 --seed 42 --repeats 10 --sweep --out runs/full
```

正式运行环境为 Python 3.12.16、NumPy 2.3.5、Windows x64。精确复现时请使用相同版本。时间随设备与负载变化。每张地图单独生成，同一搜索种子可以在四种方法间配对比较。

### 只研究蚁群和粒子群

```bash
python -m tsp_lab --algorithms ACO PSO --cities 80 --instances 24341 --repeats 5 --sweep --out runs/swarm
```

### 验证和重新生成图表

```bash
python -m unittest discover -s tests -v
python -m tsp_lab.report runs/full
```

第二条命令从已有的 `results.json` 重建 HTML 和 SVG，无需重新运行算法。使用 `python -m tsp_lab --help` 查看全部参数。

## 项目导航

| 文件 | 内容 |
| --- | --- |
| [problem.py](tsp_lab/problem.py) | 坐标、距离、最近邻、2-opt 与 1-树下界 |
| [solvers.py](tsp_lab/solvers.py) | 四种搜索算法、候选评估计数和收敛轨迹 |
| [experiment.py](tsp_lab/experiment.py) | 重复实验、单因素对照、统计和导出 |
| [report.py](tsp_lab/report.py) / [template.html](tsp_lab/template.html) | 离线报告与路线预览 |
| [tests](tests/test_lab.py) | 几何、算子、可复现性、精确小实例与已发布数据检查 |
| [results](results/) | 120 次主实验、21 行参数对照、路线及收敛数据 |

## 原项目与迁移

两份原始实验分别在 [legacy/ga](legacy/ga/) 与 [legacy/saa](legacy/saa/) 原样保存，对应 [GA 2626fc6](https://github.com/Hulot0715/GA/tree/2626fc669309eb948dbf7c77cdf813c0338f81cf) 和 [SAA c347a00](https://github.com/Hulot0715/SAA/tree/c347a009be6cae0dca044e77ef08aa9178e8b339)。复跑旧脚本需另装 Matplotlib，并在各自目录运行。原版特有的降温策略、变异方式和提前停止选项仍可在旧脚本使用。

新版保持原地图和欧氏闭环目标，统一了评估预算，重新实现搜索和报告。旧版按代数或温度停止，参数和随机数流也不同，因此历史成绩单独保留。
