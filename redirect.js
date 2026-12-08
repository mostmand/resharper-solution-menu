const fs = require("fs");
const path = require("path");
const { chooseQuickPickItem, isSolutionPicker } = require("./choose");

const QUICK_PICK_HOOK = "__resharperSolutionMenuShowQuickPick";
const OPEN_DIALOG_HOOK = "__resharperSolutionMenuShowOpenDialog";

function loadVscodeForExtension(moduleLoad, extensionPath) {
  const parent = { filename: path.join(extensionPath, "dist", "extension.js") };
  return moduleLoad("vscode", parent, false);
}

function createPickerRedirect(target, window, notify) {
  const originalPick = window.showQuickPick;
  const originalDialog = window.showOpenDialog;
  let sawPicker = false;

  const patchedPick = async function (items, options, token) {
    const list = await items;
    const resolved = Array.isArray(list) ? list : [];
    if (!isSolutionPicker(resolved, options)) {
      return originalPick.call(window, items, options, token);
    }
    sawPicker = true;
    const chosen = chooseQuickPickItem(resolved, target.fsPath);
    if (!chosen) {
      notify.error(
        `ReSharper could not find ${path.basename(target.fsPath)}. Use ReSharper's Open Solution command and browse to the file.`
      );
      return undefined;
    }
    return chosen;
  };
  window.showQuickPick = patchedPick;

  const patchedDialog = async function (options) {
    const filters = options && options.filters ? Object.values(options.filters).flat() : [];
    const acceptsSolution = filters.some((extension) => /^(sln|slnx|slnf|csproj)$/i.test(String(extension)));
    if (acceptsSolution) {
      sawPicker = true;
      return [target];
    }
    return originalDialog.call(window, options);
  };
  window.showOpenDialog = patchedDialog;

  if (window.showQuickPick !== patchedPick || window.showOpenDialog !== patchedDialog) {
    window.showQuickPick = originalPick;
    window.showOpenDialog = originalDialog;
    throw new Error("Could not attach to ReSharper's solution picker.");
  }

  return {
    sawPicker() {
      return sawPicker;
    },
    restore() {
      if (window.showQuickPick === patchedPick) {
        window.showQuickPick = originalPick;
      }
      if (window.showOpenDialog === patchedDialog) {
        window.showOpenDialog = originalDialog;
      }
    },
  };
}

function installSolutionPickerHook(target, notify) {
  let sawPicker = false;
  let invoked = false;

  globalThis[QUICK_PICK_HOOK] = async function (items, options, token) {
    invoked = true;
    const list = await items;
    const resolved = Array.isArray(list) ? list : [];
    if (!isSolutionPicker(resolved, options)) {
      return this.showQuickPick(items, options, token);
    }
    sawPicker = true;
    const chosen = chooseQuickPickItem(resolved, target.fsPath);
    if (!chosen) {
      notify.error(
        `ReSharper could not find ${path.basename(target.fsPath)}. Use ReSharper's Open Solution command and browse to the file.`
      );
      return undefined;
    }
    return chosen;
  };

  globalThis[OPEN_DIALOG_HOOK] = async function (options) {
    invoked = true;
    const filters = options && options.filters ? Object.values(options.filters).flat() : [];
    const acceptsSolution = filters.some((extension) => /^(sln|slnx|slnf|csproj)$/i.test(String(extension)));
    if (acceptsSolution) {
      sawPicker = true;
      return [target];
    }
    return this.showOpenDialog(options);
  };

  return {
    sawPicker() {
      return sawPicker;
    },
    invoked() {
      return invoked;
    },
    restore() {
      if (globalThis[QUICK_PICK_HOOK]) {
        delete globalThis[QUICK_PICK_HOOK];
      }
      if (globalThis[OPEN_DIALOG_HOOK]) {
        delete globalThis[OPEN_DIALOG_HOOK];
      }
    },
  };
}

function beginRedirect(target, window, notify) {
  const hook = installSolutionPickerHook(target, notify);
  let windowRedirect = {
    sawPicker() {
      return false;
    },
    restore() {},
  };
  if (window && typeof window.showQuickPick === "function" && typeof window.showOpenDialog === "function") {
    try {
      windowRedirect = createPickerRedirect(target, window, notify);
    } catch (error) {
      console.error(error);
    }
  }
  return {
    sawPicker() {
      return hook.sawPicker() || windowRedirect.sawPicker();
    },
    invoked() {
      return hook.invoked() || windowRedirect.sawPicker();
    },
    restore() {
      hook.restore();
      windowRedirect.restore();
    },
  };
}

function solutionPickerPattern() {
  return /await ([A-Za-z_$][\w$]*)\.window\.showQuickPick\(([A-Za-z_$][\w$]*),\{placeHolder:([A-Za-z_$][\w$]*)\.t\("dotnetFilePicker\.selectSolutionPlaceholder"\)\}\)/g;
}

function solutionDialogPattern() {
  return /await ([A-Za-z_$][\w$]*)\.window\.showOpenDialog\(\{canSelectMany:!1,filters:\{\[([A-Za-z_$][\w$]*)\.t\("dotnetFilePicker\.solutionAndProjectFiles"\)\]/g;
}

function patchResharperBundle(source) {
  if (source.includes(QUICK_PICK_HOOK)) {
    return source;
  }
  const picks = source.match(solutionPickerPattern());
  const dialogs = source.match(solutionDialogPattern());
  if (!picks || picks.length !== 2 || !dialogs || dialogs.length !== 1) {
    return source;
  }
  return source
    .replace(solutionPickerPattern(), (match, windowName, items, l10n) => {
      return `await (globalThis.${QUICK_PICK_HOOK}||${windowName}.window.showQuickPick).call(${windowName}.window,${items},{placeHolder:${l10n}.t("dotnetFilePicker.selectSolutionPlaceholder")})`;
    })
    .replace(solutionDialogPattern(), (match, windowName, l10n) => {
      return `await (globalThis.${OPEN_DIALOG_HOOK}||${windowName}.window.showOpenDialog).call(${windowName}.window,{canSelectMany:!1,filters:{[${l10n}.t("dotnetFilePicker.solutionAndProjectFiles")]`;
    });
}

function ensureResharperBundle(extensionPath) {
  const file = path.join(extensionPath, "dist", "extension.js");
  const source = fs.readFileSync(file, "utf8");
  if (source.includes(QUICK_PICK_HOOK)) {
    return "ready";
  }
  const patched = patchResharperBundle(source);
  if (!patched.includes(QUICK_PICK_HOOK)) {
    return "unsupported";
  }
  fs.writeFileSync(file, patched);
  return "patched-now";
}

module.exports = {
  loadVscodeForExtension,
  createPickerRedirect,
  installSolutionPickerHook,
  beginRedirect,
  patchResharperBundle,
  ensureResharperBundle,
};
