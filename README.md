# Vercel AI SDK Agent Practice

Minimal Next.js app using Vercel AI SDK with tool-calling.

## 1) Install

```bash
npm install
```

## 2) Configure env

Create `.env.local`:

```bash
OPENAI_API_KEY=your_openai_api_key_here
```

## 3) Run

```bash
npm run dev
```

Open `http://localhost:3000`.

Try asking:

- `帮我列出当前项目根目录下的文件`
- `读取 package.json 的前 500 个字符`
