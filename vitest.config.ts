import { defineConfig } from 'vitest/config';

// 橡树 L0 现在生成两万片以上的单片叶，几何构建明显变慢；默认 5s 不够跑完整套。
export default defineConfig({
  test: { testTimeout: 30000 },
});
