# Put Camera Lab on the internet

Camera Lab needs an `https://` address, because iPhone browsers allow the camera only on a secure page. Cloudflare gives you one for free.

- You need: this GitHub account and an email address. You do not need a payment card, a domain, or an Apple Developer account.
- Use a computer if you can. The iPhone comes in step 5.
- Never give a password, token or API key to anybody. No step here needs that.
- Cloudflare can change its pages. Button names can differ a little from this text.

**Good to know**

- The GitHub repository is public. Everybody can read the code. Do not put photos or private data in it.
- The website address is public too. It asks search engines not to list it, but everybody who has the link can open it. Your photos and results stay on your iPhone.
- The same repository contains another app, Wharton Trade Journal, which is on Vercel. Cloudflare uses only the `camera-lab` folder and does not change that app. Vercel can also start its own build of the journal after a merge. That is normal.

## Step 1. Merge the pull request

1. Open the pull request for Camera Lab on GitHub.
2. Press **Merge pull request**, then **Confirm merge**.

Cloudflare publishes the `main` branch, so this step must come first.

## Step 2. Make a free Cloudflare account

1. Open <https://dash.cloudflare.com/sign-up>.
2. Enter your email address and choose a password.
3. Open the email from Cloudflare and confirm the address.
4. If Cloudflare asks for a plan, choose **Free**. If it asks for a domain, skip that question.

If a page asks for a payment card, stop. You are on the wrong page. This app does not need one.

## Step 3. Connect GitHub

1. In the Cloudflare menu, open **Workers & Pages** (it can be inside **Compute**).
2. Press **Create application** (or **Create**).
3. Choose **GitHub** (or **Import a repository**). Do not choose Pages.
4. Sign in to GitHub if it asks.
5. GitHub asks which repositories Cloudflare may see. Choose **Only select repositories**, then **Malik-s-Repository**. Press **Install & Authorize**.
6. Back in Cloudflare, choose **Malik-s-Repository**.

## Step 4. Fill in the settings

Enter exactly these values. Some are under **Advanced settings**.

| Setting | Value |
| --- | --- |
| Project name | `camera-lab` |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory (or **Path**) | `camera-lab` |
| Builds for other branches (**Preview builds**) | Off |

- **The root directory is the most important value.** Without it, Cloudflare tries to build the other app.
- The project name must be `camera-lab`, because the configuration file has the same name.
- If you cannot turn off builds for other branches here, do it later: **camera-lab > Settings > Build > Branch control**, then clear **Enable Preview Builds**. Without this, work that is not finished can get its own public address. Never use `npx wrangler deploy` as the command for other branches, because it replaces the real app.
- Do not add variables or secrets.

Press **Save and Deploy** (or **Deploy**). Wait for the green result. This normally takes a few minutes.

Then find the address of the app on the **camera-lab** page. It looks like `https://camera-lab.YOUR-NAME.workers.dev`. If Cloudflare asks you to choose a `workers.dev` name, choose one that does not contain private information. A new address can need a few minutes before it works.

## Step 5. Open the app on the iPhone

1. Send the address to yourself, for example in Notes or Messages.
2. Open it in **Safari**. Do not open it inside another app, such as Instagram or Gmail.
3. Open part **11. Offline and privacy**. Keep the page open until you see **Offline ready**. The download is about 30 MB, so use Wi-Fi.
4. Do the tests in [TEST-GUIDE.md](TEST-GUIDE.md).

## Step 6. Add the app to the Home Screen

1. In Safari, press the **Share** button (a square with an arrow). It can be behind the **…** button.
2. Scroll down and press **Add to Home Screen**.
3. If you see **Open as Web App**, keep it on.
4. Press **Add**.
5. Open **Camera Lab** from the Home Screen.

The Home Screen app can have its own storage. Wait for **Offline ready** there too, and do the tests again.

## How updates work

1. After each merge to `main`, Cloudflare builds and publishes the new version.
2. Open the app with an internet connection, go to part 11, and press **Check for update**.
3. When the download is complete, press **Update now and reload**. First stop the camera and wait for running tests.

The old version continues to work until you press the button, or until you close the app fully and open it again. Check the version number at the top of the app.

## If something goes wrong

To see the reason for a failed build, open **camera-lab > Deployments > View build history**, then the failed build. Copy the last red lines and send them to your developer.

| Problem | What to do |
| --- | --- |
| The build says that `wrangler.jsonc` or the script `prepare:assets` is missing, or it builds the trade journal | The root directory is wrong. Open **Settings > Build**, set it to `camera-lab`, save, and retry the build. |
| The build says that the Worker name does not match | The project must have the name `camera-lab`. |
| The build says that the Node version is wrong | The file `.nvmrc` normally sets it. If that fails, open **Settings > Build > Build variables and secrets**, add `NODE_VERSION` with the value `22.24.0`, and retry. |
| The build says `dist check failed` | A file is missing, damaged or too large. Nothing was published. Send the text to your developer. |
| The page does not open | Wait five minutes. Then check that **workers.dev** is on in **Settings > Domains & Routes**. |
| The camera does not start | Use the `https://` address in Safari. Check **iPhone Settings > Apps > Safari > Camera** (on older systems: **Settings > Safari > Camera**). |
| "Offline ready" does not appear | Stay on Wi-Fi, keep the page open, and press **Repair offline files**. Do not use a private tab. |
| The app shows an old version | Use **Check for update** in part 11. If that does not help, close the app fully and open it again. |
| The repository is not in the list | On GitHub: **Settings > Applications > Cloudflare > Configure**, then add **Malik-s-Repository**. |

## Cost

The Cloudflare Free plan is enough. On the Free plan, requests for static files are free, and the build limit is 3,000 minutes per month. Camera Lab has static files only and no server code. Do not press **Upgrade**.

## Remove everything

1. **iPhone app:** touch and hold the Camera Lab icon, then **Remove App** and **Delete from Home Screen**.
2. **Safari data:** **Settings > Apps > Safari > Advanced > Website Data**, then find the `workers.dev` entry and delete it. First share the report if you want to keep the results.
3. **Website:** in Cloudflare, open **camera-lab > Settings**, scroll to the end, press **Delete**, and confirm.
4. **GitHub access:** on GitHub, open **Settings > Applications > Installed GitHub Apps > Cloudflare > Configure**, then **Uninstall**.
5. **Cloudflare account (optional):** delete it in your Cloudflare profile.

These steps do not change the trade journal.

---

Checked on 2027-01-01 against the public source text of the Cloudflare documentation on GitHub. Nobody has done these steps yet in the real Cloudflare dashboard for this app.
