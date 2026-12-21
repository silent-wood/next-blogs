---
title: Vue3 架构
category: vue
tags: [vue3, source-code]
summary: "从 monorepo 管理方式与项目结构入手，讲解 Vue3 源码的模块划分、依赖组织，以及各核心包的职责与协作关系。"
---

## Monooepo 管理项目
Monorepo 是管理项目代码的一个方式，指在一个项目仓库(repo)中管理多个模块/包(package)。 Vue3 源码采用 monorepo 方式进行管理，将模块拆分到 package 目录中。作为一个个包来管理，这样职责划分更加明确。

- 一个仓库可维护多个模块，不用到处找仓库
- 方便版本管理和依赖管理，模块之间的引用，调用都非常方便

## Vue3项目结构
![vue3结构图](/images/notes/vue/jiagou.png)

