# Workspace UI test guide

Start Aide with `pnpm dev`, sign in as the owner, and open **Workspace**. Use a private instance with `SANDBOX_PUBLIC=false`. For repeatable Assistant results, use `AIDE_LLM_PROVIDER=mock`.

## 1. Read your Google accounts

When both Google connections show **Connected**, select **Connected Google accounts** under **Assistant → Data source** and enter **What’s on my Google Calendar and in my Gmail inbox?** Click **Run task**.

- Expect **Completed** and separate Calendar and Gmail cards. Calendar shows titles and local times for up to 20 timed events over the next seven days. Gmail shows subjects from a sample of up to 10 inbox messages.
- The Assistant uses read-only Google access and withholds high-risk items. Titles and subjects appear in the signed-in live result and are kept briefly in memory for reconnects. The stored timeline retains the counts and event times. Gmail message bodies are never fetched.
- In **Usage**, the Google read task should show zero model tokens.

### Compare with the demo

Select **Sam’s demo data**, enter **What’s on Sam’s calendar and in the inbox?** and click **Run task**.

- Expect **Completed**, a streamed answer about the demo data, and a timeline with the plan, Calendar and inbox tool calls, and result counts.
- Expand **Why did Aide do that?** to see the selected tools and policy reasons.
- Open **Usage** and look for the completed task. In mock mode, its provider token counts and estimated cost should be zero.

## 2. Verify an approval requirement

In **Trust settings**, set the Calendar read tool (`list_events`) to **Ask first** and save. Return to Workspace, select **Connected Google accounts**, enter **What’s on my calendar?**, then click **Run task**.

Expect an approval-required policy reason and no Calendar tool result. Restore the tool to **Read-only** and rerun the prompt to verify that the read succeeds.

## 3. Search for sources

In **Web research**, enter **design review checklist** and click **Search sources**. In **Demo fixtures** mode, expect a dated highlight with a clickable `[1]` citation and a **Design review checklist** source card. Search **banana bread recipe** to check the empty state.

With **Live · Tavily** or **Live · Brave**, try **Next.js App Router caching official documentation**. Verify that a source card shows a title, domain, excerpt when available, and **Open source**. If research is refused, check that `web_search` is set to **Read-only** in Trust settings. [Search provider setup](./MCP.md#research-utilities-and-social-previews)

## 4. Check Google connections

Click **Refresh status** in **Google connections**. Verify Calendar and Gmail each show their own status. If both are connected, both cards should show **Connected** at the same time. For connection setup or real write tests, follow the [Google setup and approval examples](./GOOGLE-SETUP.md).

## 5. Review a morning brief

With `AIDE_MORNING_BRIEF_ENABLED=true`, keep the worker running through **08:00 UTC (2:00 PM in Dhaka)**. Refresh Workspace and look for **Morning brief**. If it suggests a reply to **Design review agenda**, click **Do it** and confirm it opens a **Pending** approval. Opening the preview leaves the mock mail unsent.
