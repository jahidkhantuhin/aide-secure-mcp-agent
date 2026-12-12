import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/.next/**',
      'packages/mcp-*/dist/**',
      '**/next-env.d.ts',
      '**/coverage/**',
      '**/.husky/**',
    ],
  },
  ...tseslint.configs.recommended,
);
