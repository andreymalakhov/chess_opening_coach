# Publish the game with GitHub Pages

Address: https://andreymalakhov.github.io/chess_opening_coach/

Anyone with the address can open the game. On GitHub Free the repository must be public too, so anyone can see the code. With GitHub Pro the repository can stay private.

## Switch it on (once)

1. In the repository's Settings, under "Danger Zone", change the visibility to public. Skip this with GitHub Pro.
2. In Settings > Pages, choose "Deploy from a branch", then `main` and `/ (root)`, and save.
3. After a few minutes, open the address in Safari on the iPhone, tap Share, then Add to Home Screen.
4. Open the game from the new icon once while online, so it can save itself for offline play.

## Update it later

Push to `main`; GitHub publishes the change within a few minutes. The number in `sw.js` must go up with every change to the game, or phones keep the old version. The new version shows the second time the game is opened.
