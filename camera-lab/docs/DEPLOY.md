# Put Camera Lab on the internet

Camera Lab needs an `https://` address, because iPhone browsers allow the camera only on a secure page. Cloudflare gives you one for free.

- You need: this GitHub account and an email address. You do not need a payment card, a domain, or an Apple Developer account. Only the optional login in step 7 can ask for payment details.
- Use a computer if you can. The iPhone comes in step 5.
- Never give a password, token or API key to anybody. No step here needs that.
- Cloudflare can change its pages. Button names can differ a little from this text.

**Good to know**

- The GitHub repository `camera-lab` is private. Only you, and the apps that you allow, can read it.
- The website is different: a private repository does not make the website private. Everybody who has the link can open the app. It asks search engines not to list it. Your photos and results stay on your iPhone and are never on the website.
- To put a login in front of the website, see step 7. It is optional.

## Step 1. Check the code

1. Open your private repository `camera-lab` on GitHub.
2. Check that the word **Private** is next to its name.
3. Check that the branch is `main`, and that you see the file `wrangler.jsonc` in the first list of files.

Cloudflare publishes the `main` branch.

## Step 2. Make a free Cloudflare account

1. Open <https://dash.cloudflare.com/sign-up>.
2. Enter your email address and choose a password.
3. Open the email from Cloudflare and confirm the address.
4. If Cloudflare asks for a plan, choose **Free**. If it asks for a domain, skip that question.

If a page asks for a payment card here, stop. You are on the wrong page. Steps 1 to 6 do not need one.

## Step 3. Connect GitHub

1. In the Cloudflare menu, open **Workers & Pages** (it can be inside **Compute**).
2. Press **Create application** (or **Create**).
3. Choose **GitHub** (or **Import a repository**). Do not choose Pages.
4. Sign in to GitHub if it asks.
5. GitHub asks which repositories Cloudflare may see. Choose **Only select repositories**, then only **camera-lab**. Press **Install & Authorize**.
6. Back in Cloudflare, choose **camera-lab**.

## Step 4. Fill in the settings

Enter exactly these values. Some are under **Advanced settings**.

| Setting | Value |
| --- | --- |
| Project name | `camera-lab` |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory (or **Path**) | Leave it empty, or `/` |
| Builds for other branches (**Preview builds**) | Off |

- The app is at the top of the repository, so do not enter a folder.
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

## Step 7 (optional). Put a login in front of the website

Cloudflare Access can show a login page to everybody, and let in only you. It works with the free `workers.dev` address.

**Read this first**

- **Payment details.** The plan is Zero Trust Free, $0, for a maximum of 50 users. But the Cloudflare documentation says that you must enter payment details during the setup, also for the Free plan, and that you are not charged. If you do not want that, stop here. The app works without this step.
- **What it protects.** The login protects the website. It does not protect the copy on your iPhone. After the first download, the app opens from the phone without a login, also offline.
- **More work for the tests.** Safari and the Home Screen app can have separate logins. So expect to log in two times.
- Do this after the app works without a login. Then you know the cause if something stops.

**Turn it on**

1. In Cloudflare, open **Zero Trust**. Choose a team name without private information. Choose the plan **Free**.
2. Open **Workers & Pages > camera-lab > Access**.
3. Press **Protect this Worker behind Access** and choose **All traffic**.
4. Under **Authentication policy**, choose **Cloudflare account**. This lets in only members of your Cloudflare account. If you never invited anybody, that is only you.
5. **Never choose "Email domain" with `gmail.com` or another public email service.** That lets in everybody who has such an address.
6. Set the session duration to the longest value (one month). Press **Apply Access**.

You then log in with your Cloudflare account.

**To use one exact email address instead (with a code by email)**

1. Open **Zero Trust > Integrations > Identity providers > Add new identity provider** and choose **One-time PIN**.
2. Open **Zero Trust > Access controls > Applications**, and edit the application for `camera-lab`.
3. Edit its policy: action **Allow**, include **Emails**, and enter only your own email address. Remove all other rules and policies.
4. Check that the application accepts the login method **One-time PIN**.

With this method you must read a code in your mail app and come back. In the Home Screen app, this can be less reliable. The Cloudflare account method does not need the code.

**Check it**

1. Open the address in a private Safari tab. You must see a login page, not the app.
2. Open it in normal Safari, log in, and wait for **Offline ready** in part 11.
3. Add the app to the Home Screen **after** the login. Open it, log in again if it asks, and wait for **Offline ready** there.
4. Close the app fully, turn on airplane mode, and open it. It must open without a login.
5. Start the camera in the Home Screen app. If the camera fails directly after a login, close the app fully and open it again.

**When the login ends**

The app continues to work. Only updates and repairs stop, with an error message. Go to part 11 and press **Sign in again**, log in, then close the app fully and open it again.

**Turn it off**

Open **Workers & Pages > camera-lab > Access** and remove the protection, or delete the application in **Zero Trust > Access controls > Applications**.

## How updates work

1. After each merge to `main`, Cloudflare builds and publishes the new version.
2. Open the app with an internet connection, go to part 11, and press **Check for update**.
3. When the download is complete, press **Update now and reload**. First stop the camera and wait for running tests.

The old version continues to work until you press the button, or until you close the app fully and open it again. Check the version number at the top of the app.

## If something goes wrong

To see the reason for a failed build, open **camera-lab > Deployments > View build history**, then the failed build. Copy the last red lines and send them to your developer.

| Problem | What to do |
| --- | --- |
| The build says that `wrangler.jsonc` or the script `prepare:assets` is missing | The root directory is wrong. Open **Settings > Build**, make it empty or `/`, save, and retry the build. |
| The build says that the Worker name does not match | The project must have the name `camera-lab`. |
| The build says that the Node version is wrong | The file `.nvmrc` normally sets it. If that fails, open **Settings > Build > Build variables and secrets**, add `NODE_VERSION` with the value `22.24.0`, and retry. |
| The build says `dist check failed` | A file is missing, damaged or too large. Nothing was published. Send the text to your developer. |
| The page does not open | Wait five minutes. Then check that **workers.dev** is on in **Settings > Domains & Routes**. |
| The camera does not start | Use the `https://` address in Safari. Check **iPhone Settings > Apps > Safari > Camera** (on older systems: **Settings > Safari > Camera**). |
| "Offline ready" does not appear | Stay on Wi-Fi, keep the page open, and press **Repair offline files**. Do not use a private tab. |
| The app shows an old version | Use **Check for update** in part 11. If that does not help, close the app fully and open it again. |
| The repository is not in the list | On GitHub: **Settings > Applications > Cloudflare > Configure**, then add **camera-lab**. |
| "Check for update" fails, but the internet works | If you use the login of step 7, it has ended. Press **Sign in again** in part 11. |

## Cost

The Cloudflare Free plan is enough. On the Free plan, requests for static files are free, and the build limit is 3,000 minutes per month. Camera Lab has static files only and no server code. Do not press **Upgrade**. The Zero Trust Free plan (only for step 7) costs $0 too, but its setup asks for payment details.

## Remove everything

1. **iPhone app:** touch and hold the Camera Lab icon, then **Remove App** and **Delete from Home Screen**.
2. **Safari data:** **Settings > Apps > Safari > Advanced > Website Data**, then find the `workers.dev` entry and delete it. First share the report if you want to keep the results.
3. **Website:** in Cloudflare, open **camera-lab > Settings**, scroll to the end, press **Delete**, and confirm.
4. **GitHub access:** on GitHub, open **Settings > Applications > Installed GitHub Apps > Cloudflare > Configure**, then **Uninstall**.
5. **Cloudflare account (optional):** delete it in your Cloudflare profile.

6. **Login (only if you did step 7):** in Cloudflare, open **Zero Trust > Access controls > Applications** and delete the application.

---

Checked on 2027-01-01 against the public source text of the Cloudflare documentation on GitHub. Nobody has done these steps yet in the real Cloudflare dashboard for this app.
