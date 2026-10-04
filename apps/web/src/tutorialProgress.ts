const KEY = "mahjong-tutorial-hongkong-done";

export function hasFinishedBasics(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markBasicsFinished(): void {
  try {
    localStorage.setItem(KEY, "1");
  } catch { /* Storage can be unavailable in private browsing. */ }
}
