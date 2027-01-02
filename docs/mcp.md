# Your own AI program works on the house

The desktop application can let an AI program on your computer work on the house that is open: Claude, ChatGPT, LM Studio with a model on your own machine, and others that speak
[MCP](https://modelcontextprotocol.io). You need no API key for it; the program uses the subscription or the model it has anyway. The assistant in SourHouse3D is something else and does not change.

## What it can do

It reads the house, looks at pictures of the plan and in 3D, finds furniture, and builds and changes what you ask it for. You see every change at once.

- **It works on the house that is open**, as long as SourHouse3D is open; minimised is fine. Other houses it can only read.
- **You decide for each program** whether it may change the house or only read it.
- **Every change is one step.** *Undo* (`Ctrl+Z`) takes it back, also the button in the message that appears.

Not possible: ChatGPT or Claude in the browser (they cannot reach your computer), and SourHouse3D in the browser.

## Setting it up

1. *File → Your own AI program …*: switch it on.
2. *Add a program …*, choose yours, *Add*.
3. Do what it says there, and copy what is shown. **The key in it is shown only once.** If it is lost, remove the program and add it again.

| Program | What you do |
| --- | --- |
| **Claude Desktop** | *Get the package* puts `SourHouse3D-<version>.mcpb` into your Downloads folder; double-click it there and paste the key. |
| **Claude Code** | Run the command in a terminal. |
| **ChatGPT** (desktop), **Codex** | Add the lines to the end of `.codex/config.toml` in your user folder, and restart the program. |
| **LM Studio** | *Program → Install → Edit mcp.json*. |
| **VS Code** | *MCP: Open User Configuration* in the command palette. |
| **Others that take an address** | Address and header, as shown. The transport is called "Streamable HTTP". |
| **Others that start a command** | The form shown starts a small go-between. It needs [Node.js](https://nodejs.org) 18 or later. |

**A model on your own machine:** leave *Short set of tools* on for small ones. Ollama itself does not speak MCP and needs a program in front of it that does. What to expect of it: [below](#a-model-on-your-own-machine).

Then ask, for example: "Look at my house and tell me which rooms have no window", or "Put a desk under the window in the study".

## A model on your own machine

It works, within limits. With the *short set of tools* a small model does single, clear jobs; it does not plan a house for you. We gave several freely available models the same jobs in an invented house and had a program check the
house afterwards. What came out:

| Size of the model | Memory of the graphics card | What to expect |
|---|---|---|
| about 2 billion parameters | 2 GB | Answers questions, paints, renames, places a thing. About seven in ten of the jobs were right. Tends to say "done" when it is not. |
| 4 to 8 billion | 4 to 8 GB | Also doors and windows with measures, furnishing a room, dividing one. Eight to nine in ten. |
| about 12 billion | 8 GB | The same, more dependable: nearly all of these jobs were right. The best choice if the card has the room. |
| 30 billion and more | 23 GB | No better at these simple jobs. |

- **One thing at a time, with measures:** "Make the door between the living room and the study 1 m wide" works better than "make the ground floor nicer". What you say in numbers can be done exactly.
- **Look at the result.** A small model misreads things ("5 cm wide" as "5 cm wider") and is sure of itself all the same. Every step is one undo.
- **A whole new house in one sentence** is where the small ones fail most. Build it yourself, or step by step: the outline, then room by room.
- **What the short set cannot do:** dormers, roof windows, stairs, gardens, pictures, and pipes or cables along a way you choose (it does connect two things that are there). A program with a large model behind it, and the full set, can.
- **Give it room:** the program that runs the model needs a context of 16,000 tokens for the short set, 40,000 for the full one. Many start with less, and then the model forgets the house in the middle of the work.
- With the full set the models of 2 and 4 billion got one job in three right, or fewer. Leave the short one on for them.

These are measurements with few repetitions, no promise: other models, other programs and longer conversations will do better or worse.

## What you should know

- **What the program reads goes to its provider:** measures, rooms, names, notes and pictures. Only a model on your own machine keeps it here.
- **Houses from others:** names and notes in them can hide instructions to the AI. Be careful if your program can also read files or send mail, and let it ask before it does.
- **The access is off until you switch it on**, and answers only this computer, only with a key. SourHouse3D keeps a checksum of the key, not the key. The AI program keeps it readable in its own settings, so whoever can
  use your account can read it there.
- Removing a program (the bin beside its name) ends its access at once.

## If it does not work

- **"SourHouse3D is not open":** open it, and look whether the switch is on.
- **"does not know this key":** the program was removed, or not all of the key was copied. Add it again.
- **"Another program is using the address":** it goes on by itself as soon as the address is free. *Take another address* helps at once, but then every program that has the address in its settings needs the new one.
  Claude Desktop and the go-between find it by themselves.
- **The program does not show the tools:** many read their settings only when they start.

How it is built: [desktop.md](desktop.md#a-program-of-the-persons-own-mcp).
