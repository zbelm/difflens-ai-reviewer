import {
  annotateFileWithLineNumbers,
  annotatePatchWithLineNumbers,
} from "./github.js";
import { FileChange, ReviewContext } from "./types.js";

export interface PromptChunk {
  index: number;
  totalChunks: number;
  files: string[];
  content: string;
}

/**
 * Splits a ReviewContext into token-budgeted chunks so large PRs or repos
 * never overflow LLM context windows while keeping file boundaries intact.
 */
export function buildContextChunks(
  context: ReviewContext,
  maxCharsPerChunk = 18_000
): PromptChunk[] {
  const header = [
    `Target Type: ${context.target.type === "pr" ? "GitHub Pull Request" : "GitHub Repository Audit"}`,
    `Title: ${context.title}`,
    context.author ? `Author: ${context.author}` : null,
    context.baseBranch ? `Branch: ${context.headBranch ? `${context.headBranch} -> ${context.baseBranch}` : context.baseBranch}` : null,
    `Description: ${context.description.slice(0, 600)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const renderedFiles: Array<{ filename: string; text: string }> = context.files.map((file) => ({
    filename: file.filename,
    text: formatFileForPrompt(file),
  }));

  if (renderedFiles.length === 0) {
    return [
      {
        index: 0,
        totalChunks: 1,
        files: [],
        content: `${header}\n\nNo reviewable source files found.`,
      },
    ];
  }

  const chunks: Array<{ files: string[]; body: string }> = [];
  let currentFiles: string[] = [];
  let currentBody = "";

  for (const item of renderedFiles) {
    const truncated =
      item.text.length > maxCharsPerChunk - 1000
        ? `${item.text.slice(0, maxCharsPerChunk - 1000)}\n... [file truncated to fit token budget]`
        : item.text;

    if (
      currentBody.length > 0 &&
      currentBody.length + truncated.length + header.length > maxCharsPerChunk
    ) {
      chunks.push({ files: currentFiles, body: currentBody });
      currentFiles = [item.filename];
      currentBody = truncated;
    } else {
      currentFiles.push(item.filename);
      currentBody = currentBody ? `${currentBody}\n\n${truncated}` : truncated;
    }
  }

  if (currentFiles.length > 0) {
    chunks.push({ files: currentFiles, body: currentBody });
  }

  return chunks.map((chunk, index) => ({
    index,
    totalChunks: chunks.length,
    files: chunk.files,
    content: `${header}\n\n--- CODE BATCH ${index + 1}/${chunks.length} ---\n\n${chunk.body}`,
  }));
}

function formatFileForPrompt(file: FileChange): string {
  const meta = `### FILE: ${file.filename} (${file.status}, +${file.additions}/-${file.deletions})`;
  if (file.patch) {
    return `${meta}\n\`\`\`diff\n${annotatePatchWithLineNumbers(file.patch)}\n\`\`\``;
  }
  if (file.content) {
    return `${meta}\n\`\`\`\n${annotateFileWithLineNumbers(file.content)}\n\`\`\``;
  }
  return `${meta}\n[No content available]`;
}
