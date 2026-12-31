# Configuring GitHub & Jira

## GitHub (Multi-Account & Enterprise)

1. Open **Settings → GitHub accounts**.
2. Click **Add account** (you can add multiple accounts, e.g. *Work* + *Personal*, or GitHub Enterprise).
3. Create a Personal Access Token on GitHub:
   - **Classic token:** `repo` scope
   - **Fine-grained token:** `Pull requests` (Read) + `Metadata` (Read)
4. Enter:
   - **Account name:** e.g. `Work`
   - **Personal access token:** paste your token (stored encrypted with AES-GCM-256)
   - **API base URL:** `https://api.github.com` (or `https://ghe.example.com/api/v3` for Enterprise)
   - **Watched repositories:** one `owner/repo` per line (optional)
5. Click **Test token** → **Save**.

---

## Atlassian Cloud (Jira)

1. Create an API token at [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens).
2. Open **Settings → Atlassian Cloud (Jira)** and enter:
   - **Site:** `yourcompany.atlassian.net`
   - **Account email:** your Atlassian login email
   - **API token:** paste your token
3. Click **Load boards**, tick the Scrum/Kanban boards you want to track, and click **Save**.
4. View your sprint progress on the **Home** dashboard or open the full **Sprint** view from the left sidebar.
