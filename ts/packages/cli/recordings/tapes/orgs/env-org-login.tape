Set Height 750
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/orgs/env-org-login.svg"
Output "recordings/ascii/orgs/env-org-login.ascii"

Hide
Type "source recordings/fixtures/org-env-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Warn when login stores another org than COMPOSIO_ORG_ID"
Enter
Show
Type "export COMPOSIO_ORG_ID=ok_e2eglobex001"
Enter
Type "composio login --user-api-key uk_e2e_acme_user_key_0001 --no-skill-install"
Sleep 300ms
Enter
Sleep 4s
