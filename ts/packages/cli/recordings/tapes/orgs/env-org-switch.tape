Set Height 500
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/orgs/env-org-switch.svg"
Output "recordings/ascii/orgs/env-org-switch.ascii"

Hide
Type "source recordings/fixtures/org-env-setup.sh login"
Enter
Sleep 1s
Show
Hide
Type "# Refuse to switch orgs while COMPOSIO_ORG_ID is set"
Enter
Show
Type "export COMPOSIO_ORG_ID=ok_e2eglobex001"
Enter
Type `composio orgs switch --org-id ok_e2eacme00001; echo "exit code: $?"`
Sleep 300ms
Enter
Sleep 4s
