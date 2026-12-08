const test = require("node:test");
const assert = require("node:assert/strict");
const { chooseQuickPickItem, isSolutionPicker, pathsEqual } = require("./choose");

test("matches the clicked solution", () => {
  const items = [
    { label: "Other.sln", uri: { fsPath: "C:\\code\\Other.sln" } },
    { label: "Mine.slnx", uri: { fsPath: "C:\\code\\nested\\Mine.slnx" } },
    { label: "Search nested", action: "searchNested" },
  ];
  const chosen = chooseQuickPickItem(items, "C:\\code\\nested\\Mine.slnx");
  assert.equal(chosen.label, "Mine.slnx");
});

test("asks ReSharper to search nested folders when the file is not at the workspace root", () => {
  const items = [
    { label: "Root.sln", uri: { fsPath: "C:\\code\\Root.sln" } },
    { label: "Search nested", action: "searchNested" },
    { label: "Browse", action: "browse" },
  ];
  const chosen = chooseQuickPickItem(items, "C:\\code\\nested\\Mine.sln");
  assert.equal(chosen.action, "searchNested");
});

test("falls back to browse when the file is missing from the nested list", () => {
  const items = [
    { label: "Other.sln", uri: { fsPath: "C:\\code\\Other.sln" } },
    { label: "Browse", action: "browse" },
  ];
  const chosen = chooseQuickPickItem(items, "C:\\code\\missing\\Mine.slnf");
  assert.equal(chosen.action, "browse");
});

test("recognizes ReSharper's solution picker", () => {
  assert.equal(
    isSolutionPicker([{ label: "A.sln", uri: { fsPath: "C:\\A.sln" } }], { placeHolder: "Select a solution or project to open" }),
    true
  );
  assert.equal(isSolutionPicker([{ label: "Something else" }], { placeHolder: "Select a color" }), false);
});

test("compares windows paths case-insensitively on any runner", () => {
  assert.equal(pathsEqual("C:\\Code\\A.sln", "c:\\code\\A.sln", "win32"), true);
  assert.equal(pathsEqual("C:\\Code\\A.sln", "C:\\Code\\B.sln", "win32"), false);
});

test("compares posix paths case-sensitively", () => {
  assert.equal(pathsEqual("/code/A.sln", "/code/A.sln", "linux"), true);
  assert.equal(pathsEqual("/code/A.sln", "/code/a.sln", "linux"), false);
});
