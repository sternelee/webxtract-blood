import { readFileSync } from "node:fs";
import { createApi } from "./core.js";

const api = createApi(async () => readFileSync(new URL("./webxtract.wasm", import.meta.url)));

export const extract = api.extract;
export const extractMany = api.extractMany;
export const ExtractError = api.ExtractError;
export const modelVersion = api.modelVersion;
