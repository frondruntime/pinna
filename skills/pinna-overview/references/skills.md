# Agent skills

<!-- Generated in the Pinna repository (github.com/frondruntime/pinna) by scripts/skills/build.ts; a change goes there, not in this file. -->
From docs/public/start/skills.md.

## Example

The agent skills are Pinna's rules for an agent, split by task. The `skills`
command line (<https://skills.sh>) installs them into a project.

```bash
npx skills add frondruntime/pinna
```

## Rules

- `pinna-overview` loads first: it maps every module and names the skill for
  each task, so an agent loads one task's rules, not all of them.
- `node_modules/@frondruntime/pinna/AGENTS.md` wins where it and a skill
  differ: it ships with the installed version, and the skills install from the
  repository.
- An agent without skills reads `/llms.txt`, which links each page's Markdown
  with its description, or `/llms-full.txt`, every page in one file.

## Skills

Each skill is built from `AGENTS.md` and these pages, and a test fails when a
skill differs from them.

| Skill | Loads for |
| --- | --- |
| `pinna-overview` | any work with Pinna, first: every module, its calls, and the skill for each task |
| `pinna-state` | boxes, computed values, models, updates, collections, views, watches, and autoruns |
| `pinna-react-components` | a React component that shows or changes state |
| `pinna-with-effect` | Effect Schema boxes and models, decoding from the wire, and Effect programs |
| `pinna-stages-and-live-data` | writes held until asynchronous work ends, optimistic writes, and state from a request or a socket |
| `pinna-saving-and-history` | snapshots, restore, undo, redo, and a log of every write |
| `pinna-testing-and-errors` | a test of code on Pinna, and an error to trace |
| `pinna-from-mobx` | code moving from MobX |

## See also

- [Start](https://pinna.frondruntime.dev/docs/start/index.md): install the packages, and the first realm.
- [Why Pinna](why.md): why the rules are what they are.
- [Errors and debugging](https://pinna.frondruntime.dev/docs/guides/errors.md): what an agent sees when it breaks one.
