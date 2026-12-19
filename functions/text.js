import { text, textReport } from "./_lib.js";

export function onRequestGet({ request }) {
  return text(textReport(request));
}
