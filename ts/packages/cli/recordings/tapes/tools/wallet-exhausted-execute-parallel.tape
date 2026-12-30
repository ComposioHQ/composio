Set Height 650
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/tools/wallet-exhausted-execute-parallel.svg"
Output "recordings/ascii/tools/wallet-exhausted-execute-parallel.ascii"

Hide
Type "source recordings/fixtures/wallet-exhausted-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Recover from an exhausted wallet during parallel execute"
Enter
Show
Type `composio execute --parallel SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' GITHUB_GET_THE_AUTHENTICATED_USER -d '{}' | jq -er .action_url`
Sleep 300ms
Enter
Sleep 4s
