# ReSharper Solution Menu

Right-click a `.sln`, `.slnx`, or `.slnf` file to open or close it in [C# by ReSharper](https://marketplace.visualstudio.com/items?itemName=JetBrains.resharper-code).

ReSharper keeps one solution open in a window. When a workspace contains many solution files, this extension opens the file you clicked instead of making you pick from the full list.

## Requirements

- Visual Studio Code or Cursor 1.90 or newer
- [C# by ReSharper](https://marketplace.visualstudio.com/items?itemName=JetBrains.resharper-code)

## Usage

In the Explorer, or on an open editor tab, right-click a solution file:

- **Open Solution in ReSharper** opens that file. Nested solutions are included. If another solution is already open, it is closed first.
- **Close Solution** closes the solution ReSharper currently has open.

The same **Close Solution** command is on the solution node in ReSharper Solution Explorer.

## Publish

Pushes and pull requests run the build workflow, which tests the extension and uploads a `.vsix`.

Publishing to the Marketplace runs when a GitHub Release is published. It needs:

1. A Marketplace publisher named `mostmand` at [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage).
2. An Azure DevOps Personal Access Token with the **Marketplace (Manage)** scope, stored as the repository secret `VSCE_PAT`.
3. A GitHub Release whose version matches `package.json`.

The publish workflow packages the current version and runs `vsce publish`.
