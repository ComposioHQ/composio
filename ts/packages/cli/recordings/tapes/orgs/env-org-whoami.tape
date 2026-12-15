Set Height 750
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/orgs/env-org-whoami.svg"
Output "recordings/ascii/orgs/env-org-whoami.ascii"

Hide
Type "source recordings/fixtures/org-env-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Show that the current org comes from COMPOSIO_ORG_ID"
Enter
Show
Type "export COMPOSIO_USER_API_KEY=uk_e2e_acme_user_key_0001 COMPOSIO_ORG_ID=ok_e2eacme00001"
Enter
Type "composio whoami"
Sleep 300ms
Enter
Sleep 4s
