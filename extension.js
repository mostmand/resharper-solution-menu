const path = require("path");
const vscode = require("vscode");
const { chooseQuickPickItem, isSolutionFile, isSolutionPicker } = require("./choose");

const RESHARPER_EXTENSION_ID = "JetBrains.resharper-code";
const OPEN_COMMAND = "resharper.solution.open";
const CLOSE_COMMAND = "resharper.solution.close";

let redirect;

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand("resharperSolutionMenu.open", (uri) => openClickedSolution(uri, false)),
    vscode.commands.registerCommand("resharperSolutionMenu.openReplacing", (uri) => openClickedSolution(uri, true))
  );
}

async function openClickedSolution(uri, replaceCurrent) {
  const target = resolveTarget(uri);
  if (!target) {
    vscode.window.showErrorMessage("Right-click a .sln, .slnx, or .slnf file to open it in ReSharper.");
    return;
  }

  const resharper = vscode.extensions.getExtension(RESHARPER_EXTENSION_ID);
  if (!resharper) {
    vscode.window.showErrorMessage("C# by ReSharper is not installed.");
    return;
  }
  if (!resharper.isActive) {
    await resharper.activate();
  }

  const commands = await vscode.commands.getCommands(true);
  if (!commands.includes(OPEN_COMMAND)) {
    vscode.window.showErrorMessage("ReSharper is still starting. Try opening the solution again in a moment.");
    return;
  }

  if (redirect) {
    vscode.window.showInformationMessage("ReSharper is already opening a solution.");
    return;
  }

  redirect = createPickerRedirect(target);
  try {
    if (replaceCurrent) {
      await vscode.commands.executeCommand(CLOSE_COMMAND);
    }
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Opening ${path.basename(target.fsPath)} in ReSharper`,
      },
      () => vscode.commands.executeCommand(OPEN_COMMAND)
    );
    if (!redirect.sawPicker()) {
      vscode.window.showWarningMessage("ReSharper did not ask which solution to open, so the clicked file was not selected.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Could not open ${path.basename(target.fsPath)} in ReSharper. ${message}`);
  } finally {
    redirect.restore();
    redirect = undefined;
  }
}

function resolveTarget(uri) {
  if (uri instanceof vscode.Uri && isSolutionFile(uri.fsPath)) {
    return uri;
  }
  const active = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri;
  if (active && isSolutionFile(active.fsPath)) {
    return active;
  }
  return undefined;
}

function createPickerRedirect(target) {
  const window = vscode.window;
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
      vscode.window.showErrorMessage(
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

function deactivate() {
  if (redirect) {
    redirect.restore();
    redirect = undefined;
  }
}

module.exports = {
  activate,
  deactivate,
};
