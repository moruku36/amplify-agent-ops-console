# Agent Ops Console – Agent Instructions

## GitHub commit attribution

- When Codex materially contributes to the changes in a commit, keep the primary author and any existing co-authors. Add the following trailer once, after a blank line at the end of the commit message:

  ```text
  Co-authored-by: Codex <267193182+codex@users.noreply.github.com>
  ```

- Do not add this trailer when Codex only reviews, pushes, or merges changes to which it did not materially contribute. Do not add empty commits or rewrite published history for attribution.
- Before pushing an attributable commit, check its message with `git log -1 --format=%B <commit>`. For a squash merge, retain the trailer once in the final squash commit message when the changes qualify. For a regular merge or rebase, preserve the trailers on the original change commits.
- After an authorized merge, verify attribution on the resulting change commit on GitHub. A README credit or a merge-commit message alone does not replace attribution on the change commit. These instructions do not grant permission to commit, push, or merge.
