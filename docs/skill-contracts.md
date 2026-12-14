# Skill contracts

In a skill's runtime.json, declare required earlier steps with an optional array.

```json
{
  "requiresSkills": [
    {"id":"parse","repo":"org/skills","version":"1.0.0"}
  ]
}
```

Only id is mandatory per entry. Use the exact version string. Without repo, more than one matching repository is ambiguous. With repeated matches the last earlier occurrence determines the version. A missing predecessor, forward reference or unsatisfied cycle blocks the plan. No skills are installed or inserted automatically. The immediate input still comes from the previous block.

A repository workflow step may pin an exact skill version in version. The workflow's own version is independent. Reload sources and review the workflow before accepting a new revision.

Custom checks the remaining Android connection and target before execution. OS permissions and live device actions still depend on the bridge. Manual JSON is checked at input time and has no static schema. Custom suggestions compare the first input, last output and ordered approval type pairs. Review purpose, privileges and steps before loading a candidate. Suggestions only scan configured repository workflows on request.
