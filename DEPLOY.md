# Put the game on your own server

The game is plain files, so the server only needs git and a web server. The address must be **https**: without it the iPhone can't keep the game for offline play.
Replace `chess.example.com` with your address. Its DNS record must already point to the server.

## 1. Check out the private repository

Run on the server, as your normal user:

```sh
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/chess_coach -N "" -C chess-server
cat ~/.ssh/chess_coach.pub
```

Add the printed line at https://github.com/andreymalakhov/chess_opening_coach/settings/keys ("Add deploy key"). Leave "Allow write access" off: the key can then only read this one repository.

```sh
sudo install -d -o "$USER" /var/www/chess_opening_coach
git clone -c core.sshCommand="ssh -i ~/.ssh/chess_coach -o IdentitiesOnly=yes" \
  git@github.com:andreymalakhov/chess_opening_coach.git /var/www/chess_opening_coach
```

## 2. Serve it

Use the block for your web server. Both hide `.git` and the other files that players don't need, and make browsers check for new versions.

### Caddy (gets the https certificate by itself)

Add to `/etc/caddy/Caddyfile`, then run `sudo systemctl reload caddy`:

```
chess.example.com {
	root * /var/www/chess_opening_coach
	@private path /.* /tests/* /package.json /DEPLOY.md
	respond @private 404
	header Cache-Control no-cache
	encode gzip
	file_server
}
```

### nginx

Save as `/etc/nginx/conf.d/chess.conf`:

```nginx
server {
    listen 80;
    server_name chess.example.com;
    root /var/www/chess_opening_coach;
    index index.html;
    add_header Cache-Control no-cache;
    gzip on;
    gzip_types text/css application/javascript text/javascript;

    location ~ ^/(\.|tests/|package\.json|DEPLOY\.md) { return 404; }
    location / { try_files $uri $uri/ =404; }
}
```

Then check it, load it and get the certificate (needs certbot with its nginx plugin):

```sh
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d chess.example.com
```

## 3. Check it

```sh
curl -sI https://chess.example.com/ | head -1            # should say 200
curl -sI https://chess.example.com/.git/config | head -1 # should say 404
```

On the iPhone, open the address in Safari, tap Share, then Add to Home Screen. Open the game from the icon once while online.

## 4. Update it later

```sh
git -C /var/www/chess_opening_coach pull --ff-only
```

Nothing needs a restart. The number in `sw.js` must go up with every change to the game, or phones keep the old version. The new version shows the second time the game is opened.
