# Models: adding, making, sharing

Besides its own catalogue SourHouse3D takes furniture that others made: a person, an AI, or you. Such models come as **packages**, files named `.sourmodel`. A package is data only, never a program; it is checked and shown before it is taken.

## Install

- In the [desktop application](../desktop.md) double-click the file.
- Or drop it onto the window, or use *File > Install and share models … > Choose a file …* (German: *Datei > Modelle installieren und teilen … > Datei wählen …*).
- Or paste text: what an AI answered can be pasted there with everything around it, or anywhere in the program with Ctrl+V.

You see pictures, sizes, author, licence and version first, then *Install*. The pieces are in the catalogue of every house afterwards, on this device; with the [optional server](../../server/README.md) on all your devices.

**Update:** install the newer version of the package. Pieces that stand in houses stay as they are; the inspector offers *Take the new version* for each. **Remove:** in the same window. Houses keep what stands in them: a house carries in itself what it shows, also when you give it to somebody who does not have the package.

## Have an AI build something

*⋯ > Have an AI build furniture …* (*Möbel von einer KI bauen lassen …*) has a button that copies the [instructions](for-ai.md). Paste them into a chat with any AI, add what you would like, and paste the answer back. If something is wrong with it, the window has a list of errors to copy back to the AI.

An agent that can run programs checks its own work with `npx sourhouse3d --check-model file.sourmodel --picture file.png`.

## From Blender and other 3D programs

Export as GLB and drop the file. What to watch: [From Blender](from-blender.md).

## Share

*Install and share models …* saves each installed package as a file, and makes a package out of the imported models of the open house (*Make a package of them …*): choose the pieces, name the author, say what others may do with it. Pass on only what you may pass on. Nothing is uploaded anywhere; you give the file to whom you like.

## For developers

- [for-ai.md](for-ai.md): the format, version `sourhouse-models/1`, complete in one page; [sourhouse-models.schema.json](sourhouse-models.schema.json): its schema. Tests hold both to the code (`test/packages-docs.test.ts`).
- `src/packages/` reads, checks and builds packages (pure, runs in the page, the worker, the server and the checker); `src/io/models/` installs them.
- Older packages have to stay as they are when something is added.
