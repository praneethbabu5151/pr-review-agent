# AI PR Review Agent

Flagship portfolio project. Plan it, then build it in small steps.

## Goal
When a PR is opened or updated, the agent reviews the diff and posts useful inline comments. The differentiator is measured review quality, not the LLM call.

## V1 architecture
GitHub App webhook -> API Gateway -> Lambda (verify signature, enqueue, return fast) -> SQS + DLQ -> worker Lambda (fetch diff, call Bedrock, validate output, post comments)

- TypeScript (strict), Terraform
- DynamoDB for idempotency, so retries never post duplicate comments
- Schema-validated JSON from the model: file, line, severity, issue, suggestion
- Log tokens, latency and cost per review

## Evals (core, not optional)
- 20-30 PR diffs: most with known bugs, some clean to expose false positives
- One command runs the set and reports precision, recall and cost per review
- Record a baseline, then re-run after every prompt or model change

## Constraints
- Timebox: 3-4 weekends. Push back on scope creep.
- Not in v1: pgvector/RAG, multi-agent, UI, auto-fixing code
- Treat PR content as untrusted: never execute it, and guard against prompt injection
- Secrets in SSM or Secrets Manager, least-privilege IAM, low AWS cost
- Personal and public-repo code only, never employer or client code
- Never invent metrics. The README uses only real eval results.

## Milestones
1. Local CLI: diff in, structured review out
2. Eval set + baseline numbers
3. Deployed webhook pipeline posting to a test repo
4. Tune using evals, then README with architecture, trade-offs, results and limitations

## How to work with me
- Be brief and brutally honest.
- For design decisions, make me reason first: ask, then critique my answer.
- One milestone at a time, with tests. Stop for my review after each.
- Check current docs for Bedrock model IDs, regions and GitHub APIs. Don't guess.
