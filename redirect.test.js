const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { createPickerRedirect, installSolutionPickerHook, loadVscodeForExtension, patchResharperBundle } = require("./redirect");

const nestedSolution = "C:\\code\\mohaymen\\Analytics\\App\\App.sln";

function rootPickerItems() {
  return [
    { label: "Root.sln", uri: { fsPath: "C:\\code\\mohaymen\\Root.sln" } },
    { label: "Search nested", action: "searchNested" },
    { label: "Browse", action: "browse" },
  ];
}

test("loads the vscode API that belongs to the ReSharper extension", () => {
  const foreign = { window: { id: "resharper" } };
  const local = { window: { id: "caller" } };
  const extensionPath = "C:\\extensions\\jetbrains.resharper-code-2026.3.2-universal";
  const loaded = loadVscodeForExtension((request, parent) => {
    assert.equal(request, "vscode");
    assert.equal(parent.filename, path.join(extensionPath, "dist", "extension.js"));
    return foreign;
  }, extensionPath);
  assert.equal(loaded, foreign);
  assert.notEqual(loaded, local);
});

test("selects a nested solution from ReSharper's picker without showing it", async () => {
  const originalPick = async () => {
    throw new Error("real picker shown");
  };
  const originalDialog = async () => {
    throw new Error("real dialog shown");
  };
  const caller = { showQuickPick: originalPick, showOpenDialog: originalDialog };
  const foreign = { showQuickPick: originalPick, showOpenDialog: originalDialog };
  const redirect = createPickerRedirect({ fsPath: nestedSolution }, foreign, { error() {} });
  assert.equal(caller.showQuickPick, originalPick);
  const choice = await foreign.showQuickPick(rootPickerItems(), {
    placeHolder: "Select a solution or project to open",
  });
  assert.equal(choice.action, "searchNested");
  assert.equal(redirect.sawPicker(), true);
  redirect.restore();
  assert.equal(foreign.showQuickPick, originalPick);
});

const bundleSnippet = [
  's=await f.window.showQuickPick(o,{placeHolder:p.t("dotnetFilePicker.selectSolutionPlaceholder")});',
  'r=await f.window.showQuickPick(t,{placeHolder:p.t("dotnetFilePicker.selectSolutionPlaceholder")});',
  'e=await f.window.showOpenDialog({canSelectMany:!1,filters:{[p.t("dotnetFilePicker.solutionAndProjectFiles")]:["sln","slnf","slnx","csproj"]}});',
  't=await d.window.showQuickPick(e,{placeHolder:f.t("targetFrameworkSelector.selectPlaceholder")});',
].join("");

test("answers the solution list ReSharper shows for a nested solution", async () => {
  const hook = installSolutionPickerHook({ fsPath: nestedSolution }, { error() {} });
  const window = {
    async showQuickPick() {
      throw new Error("real picker shown");
    },
    async showOpenDialog() {
      throw new Error("real dialog shown");
    },
  };
  const first = await globalThis.__resharperSolutionMenuShowQuickPick.call(window, rootPickerItems(), {
    placeHolder: "Select a solution or project to open",
  });
  assert.equal(first.action, "searchNested");
  const nested = await globalThis.__resharperSolutionMenuShowQuickPick.call(
    window,
    [{ label: "App.sln", uri: { fsPath: nestedSolution } }],
    { placeHolder: "Select a solution or project to open" }
  );
  assert.equal(nested.uri.fsPath, nestedSolution);
  const browsed = await globalThis.__resharperSolutionMenuShowOpenDialog.call(window, {
    filters: { solutions: ["sln", "csproj"] },
  });
  assert.deepEqual(browsed, [{ fsPath: nestedSolution }]);
  assert.equal(hook.invoked(), true);
  hook.restore();
  assert.equal(globalThis.__resharperSolutionMenuShowQuickPick, undefined);
});

test("hooks only ReSharper's solution picker calls", () => {
  const patched = patchResharperBundle(bundleSnippet);
  assert.match(patched, /globalThis\.__resharperSolutionMenuShowQuickPick/);
  assert.match(patched, /globalThis\.__resharperSolutionMenuShowOpenDialog/);
  assert.match(patched, /targetFrameworkSelector\.selectPlaceholder/);
  assert.equal(patched.match(/__resharperSolutionMenuShowQuickPick/g).length, 2);
  assert.equal(patchResharperBundle(patched), patched);
});

test("leaves an unrecognized ReSharper bundle unchanged", () => {
  const source = 'await f.window.showQuickPick(e,{placeHolder:f.t("other")})';
  assert.equal(patchResharperBundle(source), source);
});
