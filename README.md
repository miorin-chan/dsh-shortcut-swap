# Swap shortcuts

[简体中文](README.zh.md)

Swap the current keyboard shortcuts of two commands without first clearing either one by hand.

To migrate, disable `@miorin/dsh-sidebar-shortcut-swap` and install `@miorin/dsh-shortcut-swap`.
Check your saved pairs in the same browser origin or desktop app, then remove the old plugin.
Your native shortcuts stay unchanged.

1. Open the plugin page. Select two editable commands or enter their exact IDs, then click **Add pair**.
   You can save multiple pairs. The sidebar toggles come as a removable example.
2. Check the displayed keys and click **Swap** here or in **Settings → General** under **Keyboard shortcuts**.
   If only one command has a shortcut, the key moves to the other command.
3. Click **Swap** again to reverse the exchange.
   Each click uses the latest bindings, including intervening edits.

The plugin saves only the command IDs in this browser or desktop app.
Adding or removing a pair, enabling the plugin or disabling it leaves the native shortcuts untouched.
Swapped keys remain in **Keyboard shortcuts**.
If a command is unavailable, both keys are identical or unset, or the settings are unreadable or conflicted,
the row explains why swapping is disabled.

To install from a source checkout, run `pnpm install --frozen-lockfile`, then choose the directory
in **Plugins → Add plugin**.

[Project documentation](docs/README.md)
