Set Height 950
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Set Framerate 15
Output "recordings/svgs/tools/wallet-exhausted.svg"
Output "recordings/ascii/tools/wallet-exhausted.ascii"

Hide
Type "source recordings/fixtures/wallet-exhausted-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Recover from an exhausted Instant wallet"
Enter
Show
Type `composio execute SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' | jq -r .error`
Enter
Sleep 2s
Type `composio run 'execute("SLACK_SEND_MESSAGE", {channel:"general",text:"hello"}).catch(e => console.error(e.message))'`
Enter
Sleep 2s
Type `composio run 'const send = await proxy("slack"); await send("/api/test").catch(e => console.error(e.message))'`
Enter
Sleep 2s
Type `composio execute --parallel SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' GITHUB_GET_THE_AUTHENTICATED_USER -d '{}' | jq -r .userActionRequired`
Sleep 300ms
Enter
Sleep 4s
