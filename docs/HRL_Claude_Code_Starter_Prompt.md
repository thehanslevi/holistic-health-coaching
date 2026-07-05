# HRL App: Claude Code Starter Prompt and Setup Instructions
# Date: June 17, 2026

---

## BEFORE YOU OPEN CLAUDE CODE

### Step 1: Download these files from your Claude project

From the Claude project (claude.ai), download:

- HRL_Workout_Tracker_v2.tsx (the tracker component)
- HRL_Coach_System_Prompt.md (the AI coach system prompt you just created)
- HRL_Project_Instructions.md (save the project instructions you pasted as this)

Put them somewhere easy to find, like your Desktop or a folder called hrl-app-source.

### Step 2: Get an Anthropic API key

Go to console.anthropic.com. Sign in, create a new API key, copy it. You
will need it during setup. Do not put it in any file that will be committed
to git.

### Step 3: Check Node.js version

In Terminal: `node --version`
It needs to be 20.9.0 or higher. If it is older, update at nodejs.org.

### Step 4: Install Claude Code if you have not already

`npm install -g @anthropic-ai/claude-code`

Then from any folder: `claude`

---

## SCAFFOLD THE PROJECT FIRST (do this in Terminal, not Claude Code)

Run these commands in Terminal before opening Claude Code:

```bash
mkdir -p ~/Projects
cd ~/Projects
npx create-next-app@latest hrl-app \
  --typescript \
  --tailwind \
  --app \
  --turbopack \
  --no-src-dir
cd hrl-app
```

This creates the app at hrlevinson/Projects/hrl-app.

This gives you a clean Next.js 16 project with TypeScript, Tailwind, and the
App Router. Claude Code performs better when it starts from a real scaffold
rather than building from scratch.

### Create your .env.local file (never commit this)

Inside the hrl-app folder, create a file called `.env.local`:

```
ANTHROPIC_API_KEY=your_key_here
```

Make sure `.env.local` is in your `.gitignore` (it is by default in Next.js).

### Copy your source files in

```bash
mkdir -p src/components src/lib docs
cp ~/Desktop/hrl-app-source/HRL_Workout_Tracker_v2.tsx src/components/WorkoutTracker.tsx
cp ~/Desktop/hrl-app-source/HRL_Coach_System_Prompt.md docs/
cp ~/Desktop/hrl-app-source/HRL_Project_Instructions.md docs/
```

If your source files are somewhere other than ~/Desktop/hrl-app-source,
adjust the path accordingly. The destination paths stay the same.

---

## THE CLAUDE CODE STARTER PROMPT

Open Claude Code from inside the hrl-app folder (`cd hrl-app && claude`), then
paste this prompt exactly:

---

I am building a personal health and training app called the HRL App. The
scaffold is already created with create-next-app (Next.js 16, TypeScript,
Tailwind, App Router). Here is what I need you to build.

**What the app is:**
A two-tab personal app. Tab 1 is a workout tracker. Tab 2 is an AI coach
chat interface. They are the same app, same page, just two tabs.

**Tab 1: Workout Tracker**
The component already exists at src/components/WorkoutTracker.tsx. It is a
complete workout logging tool. Import it and render it inside Tab 1. Do not
modify it unless it has import errors. It uses React state and a window.storage
API for persistence.

**Tab 2: AI Coach**
A clean chat interface. User types a message, hits send, gets a streaming
response from Claude. The interface should:
- Show a conversation history (messages scroll upward, input at the bottom)
- Support streaming so the response appears token by token
- Have a text area for the user input and a Send button
- Have a "New conversation" button that clears the history
- At the top of Tab 2, show a small optional text area labeled "Paste recent
  workout log here (optional context for coach)" — whatever the user pastes
  there gets prepended to their message as context before it is sent to Claude

**API route:**
Create src/app/api/coach/route.ts as a POST handler. It should:
- Accept { messages, context } in the request body
- Import the system prompt from src/lib/system-prompt.ts
- If context is provided, prepend it to the first user message as:
  "RECENT CONTEXT:\n{context}\n\n---\n\nUser message: {message}"
- Call the Anthropic SDK with streaming enabled
- Use model: "claude-sonnet-4-6"
- Use max_tokens: 2048
- Enable prompt caching on the system prompt using cache_control:
  { type: "ephemeral" } on the system parameter to reduce API costs
- Stream the response back to the browser as a ReadableStream

The API route template:

```ts
import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";

const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { messages, context } = await req.json();

  const processedMessages = context
    ? [
        {
          role: "user" as const,
          content: `RECENT CONTEXT:\n${context}\n\n---\n\n${messages[0].content}`,
        },
        ...messages.slice(1),
      ]
    : messages;

  const stream = await client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 2048,
    system: [
      {
        type: "text",
        text: SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: processedMessages,
  });

  const readableStream = new ReadableStream({
    async start(controller) {
      for await (const chunk of stream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta.type === "text_delta"
        ) {
          controller.enqueue(new TextEncoder().encode(chunk.delta.text));
        }
      }
      controller.close();
    },
  });

  return new Response(readableStream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
```

**System prompt file:**
Create src/lib/system-prompt.ts. Read the content of docs/HRL_Coach_System_Prompt.md
and extract the text that comes after the line "## SYSTEM PROMPT (paste below
this line into system-prompt.ts)". Export it as:

```ts
export const SYSTEM_PROMPT = `[that text]`;
```

**Main page layout:**
src/app/page.tsx should render a tab bar at the top with "Tracker" and "Coach"
tabs. Active tab highlighted in dark navy (#1e3a5f). Background white.
Max width 520px centered. Clean and minimal — this is a mobile-first app.

**Navigation:**
Simple tab state in page.tsx. No router needed. Just useState for activeTab.

**Do not:**
- Add authentication
- Add a database
- Use any third-party component library
- Add unnecessary features
- Modify WorkoutTracker.tsx unless it has import errors that prevent the build

**Install the Anthropic SDK first:**
`npm install @anthropic-ai/sdk`

**After scaffolding:**
Run `npm run dev` and confirm both tabs render and the API route accepts a
request without errors. Tell me what to test.

---

## AFTER CLAUDE CODE SCAFFOLDS THE APP

Test in this order:

1. `npm run dev` in Terminal. Go to localhost:3000.
2. Click the Tracker tab. Confirm the workout tracker loads and you can log a
   session.
3. Click the Coach tab. Type "What should I focus on today?" Send it. Confirm
   you get a streaming response.
4. Paste a workout log into the context box, send a message, confirm the coach
   references it.

If the Tracker tab shows an import error, tell Claude Code the error message
and ask it to fix only the import, not the component logic.

---

## DEPLOYING TO VERCEL (optional, when ready)

```bash
npm install -g vercel
vercel
```

Vercel will ask you to log in and will detect the Next.js project
automatically. When it asks about environment variables, add ANTHROPIC_API_KEY
with your key. Your app will be live at a vercel.app URL in under 2 minutes.

The API key stays server-side in Vercel's environment, never in the browser.

---

## FILE STRUCTURE WHEN DONE

```
hrl-app/
  src/
    app/
      page.tsx                  (tab shell: Tracker + Coach)
      layout.tsx                (Next.js root layout)
      api/
        coach/
          route.ts              (Claude API call, server-side)
    components/
      WorkoutTracker.tsx        (your existing tracker, untouched)
      AICoach.tsx               (the chat interface)
    lib/
      system-prompt.ts          (the coach system prompt string)
  docs/
    HRL_Coach_System_Prompt.md  (source of truth for the prompt)
    HRL_Project_Instructions.md (your project brief, reference only)
  .env.local                    (ANTHROPIC_API_KEY — never commit)
  .gitignore                    (includes .env.local by default)
  package.json
  next.config.ts
```

---

## KEEPING THE COACH CURRENT

The system prompt in src/lib/system-prompt.ts is the stable context layer.
Update it when:
- Medications change
- Training phase changes
- A new orthopedic status is confirmed
- Eating pattern context changes

Dynamic context (recent logs, current week) gets pasted into the optional
context box in the Coach tab at runtime, so you do not need to update the
system prompt every session.

When you are ready to update the system prompt, edit
docs/HRL_Coach_System_Prompt.md first (your source of truth), then paste
the updated text into src/lib/system-prompt.ts.
