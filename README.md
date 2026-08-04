# 每日训练

本地优先的每日训练管理应用。维护动作库、安排当日训练、记录完成情况，数据保存在浏览器 IndexedDB 中，无需后端。

## 功能

### 今日训练

- 按日期查看与编辑训练清单
- 从动作库添加项目（支持分类全选）
- 勾选完成、备注、拖拽排序
- 复制历史某天 / 套用模板 / 保存为模板
- 批量选择删除
- 侧栏「今日」始终回到当天

### 动作库

- **动作管理**：分类与动作 CRUD，分类可拖拽排序
- **模板管理**：双栏布局，创建可复用动作组合；详情按组别展示；支持应用到今天、编辑、复制、删除

### 历史统计

- 近 7 日 / 30 日完成率、训练天数等统计
- 训练记录列表，可跳转某日或删除记录
- 近期进度图表

## 技术栈

- [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite 6](https://vite.dev/)
- [Dexie.js](https://dexie.org/)（IndexedDB）
- [@dnd-kit](https://dndkit.com/)（拖拽排序）
- [Vitest](https://vitest.dev/) + Testing Library

## 快速开始

```bash
npm install
npm run dev
```

开发服务器默认运行在 [http://localhost:5174](http://localhost:5174)。

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 类型检查并构建生产包 |
| `npm run preview` | 预览生产构建 |
| `npm run test` | 运行测试 |
| `npm run test:watch` | 监听模式运行测试 |

## 项目结构

```
src/
├── components/     # UI 组件（今日、动作库、历史等）
├── db/             # IndexedDB 模型、仓库、种子数据
├── lib/            # 日期、错误提示等工具
├── views/          # 页面级视图
├── App.tsx         # 路由与全局状态
└── main.tsx        # 入口
```

## 数据说明

- 首次打开会自动写入预设动作分类与动作（见 `src/db/seed-catalog.ts`）
- 训练记录中的动作名称、分类、组别以快照形式保存，后续修改动作库不会影响历史记录
- 数据仅存于当前浏览器，清除站点数据会丢失记录

## License

Private project.
