# Pinned filter lists

The extension's blocking and hiding rules are generated from the two files here. They are
copies of other people's work, unchanged, under their own licenses; the headers
inside each file and [`lists.json`](lists.json) say which.

| File           | List                                         | License                                                                               | Authors                                 |
| -------------- | -------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| `easylist.txt` | [EasyList](https://easylist.to/)             | [GPLv3+ or CC BY-SA 3.0+](https://easylist.to/pages/licence.html), used under the GPL | The EasyList authors                    |
| `abpvn.txt`    | [ABPVN List](https://github.com/abpvn/abpvn) | [GPLv3](https://github.com/abpvn/abpvn/blob/master/LICENSE)                           | ABPVN ([abpvn.com](https://abpvn.com/)) |

The GPL-3.0 text is in [`../LICENSE`](../LICENSE).

To move to a newer list, replace the file and set its `version`, `date`,
`source` and `sha256` in `lists.json`. The sha256 is that of the file with `LF`
line ends. The build fails when it does not match.
