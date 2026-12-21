/**
 * A copy of `ts/packages/cli/release-keys.pem`, kept as a string so the compiled binary and the
 * npm build carry it without a file loader. `test/release-keys-drift.test.ts` keeps the two equal.
 */
export const RELEASE_KEYS_PEM = `# Public keys that verify signed composio CLI releases.
# Each key follows a "# role" line: beta signs beta manifests, stable signs stable manifests
# and the stable index, recovery (kept offline) signs anything, including the key list.
# install.sh, install.ps1 and src/release-keys.ts carry copies; test/release-keys-drift.test.ts
# fails when they differ.
# role beta
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAmvHjtEl7vUXuQ3m6IwSL
GCbISJaGI9GYvwKmtnyBaW/KOV1GdNSRV1PREcHB9O5OzoTZQLP/PZkbfU301NHT
Vlj173A1kDF260aLxw6UUhMlzvWCHHNzYNLrh+PFKyWIDft3CXF2FgOYyIT/jqKh
ZLVzjKh+x/ehriVZFTnYjjaBfEWxXdu7LLEE19+NCIEdtFSS0yaDkoTJyVVvQCXF
HUIF+/P30REqziZmbYlD7eim8Cbg+9IBE5JItkU0FyDRHnkwuWait+JvzUO1BcyK
AiUg7z24DkEnPtY+MDnfHE2UEBTHkw5f1lAOQvT/YW9Elxll+CiZGsJoYrRArtGE
038D0dZgKkwow8fBxUc/+wVsL/+y3BazajjHRyljha231/vAYVtOY5b04XGkuGjC
OLFtFKf8z9nfDeQfbk36KNe3MJ1/8wn1simL/2bgdwVNPmPyaF/StrBTtAsOFU1n
KLhybTN1MOauTpnsCNrH5fYh4K4+f6n1QLlVPlQOmtfpAgMBAAE=
-----END PUBLIC KEY-----
# role stable
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAmX3WE108e0kl/nsPRAGc
jOkp8XFdsdOQaY2HXTl54Pknv/kZSjqdecW6k/kclVGN5BT6JRlSlNndYqDwa1As
U/GEiOXO9aDLL93WO1Denm7gCV8hYxMRXJw5n5umhtLZvpQmK3PisyDye7/Uw0jS
CwBkBx7yV0ivr9RWcegFMuF1nJqnTb29nmGXA0cNnEG0kLyZ12HoRGBroNUnrY4j
X9nkLN4GIgquTWAfown+94wf170He2u5bn7gS6F3bY7eIYLl9o/qespZRn6bHtE1
Xgz9sRFjbJ9rToNhhLNptL3xYATjjTsT/gaoAIFhsxtNh1FlS/2ECA7ryCngPgCk
JiKay5RaOMlKNsGSeiqIOpgl6EJ4DQznRBhqIdO/uID63/A9XczkOGAE7gQTQoP4
ryIE4XhWjbYxuxVxCQ59iPQF+Qf7LSi6Zu7IzFDo3V9YwgcCnPOZbCyCu0Xjnvok
mbYzjIo18bDyTf7vBp+bL26ZTG3zInijrxgn8osxrboTAgMBAAE=
-----END PUBLIC KEY-----
# role recovery
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAtitjWL7xi/SPFRb6bNJX
phek+5cRGyvQmUpDs1QbJdxAh5xuBOgSodRaR/BwymqH5LNKLITPHTlSVCmw3dCE
9IKqm2uFgZWD2WsaYAU/oLE1omFU/5119DcyapU1UspTxUHfVL0tEvkGpFX3XRuf
VfyuLdFj8sxNubETmOML68c3Iezi8Y47UKM2MwKosSLzyEP98lgG77rqemPD6UBO
VFximZkHsOJp+AqE6mWtC8F7WX3O2xszBg4zbgG2vgoT5eNtKh298EEAs0yLxEiZ
MmI8ADivN8RHb+YykQEOnfWliGFiMZJFG+LwYMwYKini5eF1RPpWlLB2IK/XB7i0
jgXSyXTzIQyWKoKWap3FL5YyxCkFzm3ZWAKaEeWAuLfTlfbQ9Fx643SzGAcC3u71
/TuzoDEhvpjp7sV1Bf3RviWRg3AT+JnlAP0gW0tMF668JHTf+v083JLlLPIDMelO
HR6vEpUesNsSCVBUSnS5BQdjE0qLOUMCdupwp3qgItwNAgMBAAE=
-----END PUBLIC KEY-----
`;
