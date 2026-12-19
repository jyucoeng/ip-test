import { json, meInfo } from "../_lib.js";

export function onRequestGet({ request }) {
  return json(meInfo(request));
}
