import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...coreWebVitals,
  ...typescript,
  {
    // eslint-config-next 16 新增的 React Compiler 類規則：舊程式的既有寫法（讀 localStorage 後 setState 等）行為正確，先降為警告，之後再逐步改
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "public/**", // 第三方／預先打包的靜態檔（彈簧計算網頁版）
    ],
  },
];

export default eslintConfig;
