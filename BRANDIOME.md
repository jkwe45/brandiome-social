# Brandiome Social

A modified version of [Postiz](https://github.com/gitroomhq/postiz-app), based on v2.31.0 and
licensed under the same [AGPL-3.0](LICENSE). It is not affiliated with or endorsed by Postiz.

- `main` mirrors upstream and gets no changes of its own.
- `brandiome` holds our changes on top of an upstream release tag.
- `.github/workflows/brandiome-image.yml` builds, starts, checks and publishes the image.

To update, merge the new upstream release tag into `brandiome`:

```bash
git fetch upstream refs/tags/vX.Y.Z:refs/tags/vX.Y.Z
git merge vX.Y.Z
```

Keep our features in files of their own, and edits to upstream files small.
Do not push upstream tags to this repository: they start upstream's release workflows.
