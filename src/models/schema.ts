import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ReviewSchema } from "../finding.ts";

/** The output format in the shape Claude expects. Its `schema` is plain JSON Schema, so Converse uses it too. */
export const reviewFormat = zodOutputFormat(ReviewSchema);

/** Some models count hidden reasoning toward this limit, so leave plenty of room. */
export const MAX_OUTPUT_TOKENS = 16_000;
