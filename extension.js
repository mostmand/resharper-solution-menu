const path = require("path");
const Module = require("module");
const vscode = require("vscode");
const { isSolutionFile } = require("./choose");
const { beginRedirect, ensureResharperBundle, loadVscodeForExtension } = require("./redirect");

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

  let bundle;
  try {
    bundle = ensureResharperBundle(resharper.extensionPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Could not prepare ReSharper to open ${path.basename(target.fsPath)}. ${message}`);
    return;
  }
  if (bundle === "patched-now") {
    vscode.window.showInformationMessage(
      "Reload the window, then right-click the solution again. ReSharper needs to restart before it can open the file you clicked."
    );
    return;
  }

  redirect = beginRedirect(target, resharperWindow(resharper), {
    error(message) {
      vscode.window.showErrorMessage(message);
    },
  });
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
    if (!redirect.invoked()) {
      vscode.window.showInformationMessage(
        "Reload the window, then right-click the solution again. ReSharper is still running the copy that shows this list."
      );
    } else if (!redirect.sawPicker()) {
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

function resharperWindow(resharper) {
  try {
    const api = loadVscodeForExtension(Module._load, resharper.extensionPath);
    if (api && api.window && typeof api.window.showQuickPick === "function") {
      return api.window;
    }
  } catch (error) {
    console.error(error);
  }
  return vscode.window;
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
