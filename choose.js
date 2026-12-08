const path = require("path");

const SOLUTION_EXTENSIONS = new Set([".sln", ".slnx", ".slnf"]);

function isSolutionFile(fsPath) {
  return SOLUTION_EXTENSIONS.has(path.extname(fsPath).toLowerCase());
}

function pathsEqual(left, right, platform = process.platform) {
  if (!left || !right) {
    return false;
  }
  const pathApi = platform === "win32" ? path.win32 : path.posix;
  const normalize = (value) => {
    const resolved = pathApi.resolve(value);
    return platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}

function isSolutionPicker(items, options) {
  if (!Array.isArray(items) || items.length === 0) {
    return false;
  }
  const placeholder = options && typeof options.placeHolder === "string" ? options.placeHolder : "";
  if (/solution or project/i.test(placeholder)) {
    return true;
  }
  return items.some((item) => {
    if (!item || typeof item !== "object") {
      return false;
    }
    if (item.action === "searchNested" || item.action === "browse") {
      return true;
    }
    const fsPath = item.uri && item.uri.fsPath;
    return typeof fsPath === "string" && isSolutionFile(fsPath);
  });
}

function chooseQuickPickItem(items, targetFsPath) {
  const match = items.find((item) => item && item.uri && pathsEqual(item.uri.fsPath, targetFsPath));
  if (match) {
    return match;
  }
  const nested = items.find((item) => item && item.action === "searchNested");
  if (nested) {
    return nested;
  }
  return items.find((item) => item && item.action === "browse");
}

module.exports = {
  isSolutionFile,
  isSolutionPicker,
  chooseQuickPickItem,
  pathsEqual,
};
