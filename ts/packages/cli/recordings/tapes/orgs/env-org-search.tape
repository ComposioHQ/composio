Set Height 500
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/orgs/env-org-search.svg"
Output "recordings/ascii/orgs/env-org-search.ascii"

Hide
Type "source recordings/fixtures/org-env-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Run a root command with only COMPOSIO_USER_API_KEY and COMPOSIO_ORG_ID"
Enter
Show
Type "export COMPOSIO_USER_API_KEY=uk_e2e_acme_user_key_0001 COMPOSIO_ORG_ID=ok_e2eacme00001"
Enter
Type `composio search "send a slack message" 2>/dev/null | jq -r '.results[0].primary_tool_slugs[]'`
Sleep 300ms
Enter
Sleep 4s
