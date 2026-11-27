# Anime news editorial workflow

This n8n workflow helps a UK anime community moderator turn five news feeds into an illustrated, sourced Discord post. The moderator can reject a draft to request a different story for the same edition. Only an approved draft reaches the public channel.

[View the editable n8n workflow](anime-news.workflow.json)

## How an edition works

| Stage | What happens |
| --- | --- |
| Collect | A manual trigger or an 08:00 or 16:00 Europe/London schedule reads the editorial history and RSS feeds from Anime News Network, Anime UK News, Anime Corner, Anime Herald and Anime Limited. Rules remove previously reviewed links, filter by age and keep up to four candidates per publisher. |
| Select and draft | Local Qwen compares headlines and excerpts, selects an announcement and drafts the post from the publisher’s article. Rules check the image file and compare supporting quotes and numbers with the source. A separate Qwen step inspects the actual image. |
| Review | The bot sends the draft with its headline, text, image and source to a private review channel. A server administrator or owner chooses **Approve** or **Reject** inside Discord. |
| Publish or replace | Approval publishes the reviewed post and records the outcome. Rejection excludes the story and sends the same edition back for a replacement. If the shortlist runs out, the workflow refreshes its feeds. An unanswered review expires after six hours. |

## Run your own copy

The original deployment used Docker Desktop, n8n 2.49.8 and the local multimodal model `qwen3.8-flash-next-iq3_xxs`, served by Strata through an OpenAI-compatible API. The Compose file runs n8n, the Discord button relay and a proxy to the model on the Docker host. Run Strata separately.

1. Clone or download this repository. Set up a Discord bot in your own server and create two text channels, one private for review and one for public posts. Give the bot **View Channel**, **Send Messages**, **Embed Links**, **Attach Files** and **Read Message History** in both. Give reviewers access to the private channel. The decision buttons check the server owner or Administrator permission.
2. Copy `.env.example` to `.env`. Enter the server ID and private review channel ID. Create a `secrets` directory and save the bot token alone in `secrets/discord-bot-token`. The relay reads that file as a Docker secret.
3. Start the local model API on host port 8080, reachable from Docker Desktop. Run `docker compose up -d --build`. Open the n8n editor on loopback port 5679 and complete first-time setup.
4. In the n8n project, create a data table with five **String** columns named `sourceUrl`, `headline`, `status`, `messageId` and `edition`. Copy its table ID.
5. Save a copy of `anime-news.workflow.json`. In a text editor, replace every occurrence of `__DISCORD_GUILD_ID__`, `__DISCORD_REVIEW_CHANNEL_ID__`, `__DISCORD_NEWS_CHANNEL_ID__` and `__N8N_EDITORIAL_TABLE_ID__` with the corresponding IDs. Keep the JSON quotation marks. In n8n, select **Import from File** and open your configured copy.
6. Create a **Discord Bot API** credential with the same bot token and select it on each Discord message node. For the three Qwen Chat Model nodes, create and select an **OpenAI API** credential with base URL `http://strata:8080/v1`. Supply the API key your model server expects, or a non-secret placeholder for a local server without authentication. If your model uses another identifier, select it on all three model nodes. The artwork step needs a model that accepts images.
7. Execute one manual edition and review the bot’s message in Discord. Publish the workflow in n8n to enable the scheduled editions. The Discord message nodes handle messages and attachments. The included custom node and relay add the decision buttons and resume the waiting execution.

The one custom n8n node in the assessed workflow registers the review message and wait callback with the relay. The relay receives the button click from Discord. A stock n8n installation can perform the same registration using a built-in HTTP Request node that posts the same two fields to the relay.

Keep the n8n editor’s loopback port at 5679 with this Compose configuration. The relay validates the internal review callback against that setting.
