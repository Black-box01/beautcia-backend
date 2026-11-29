import { Injectable, Logger } from '@nestjs/common';

/**
 * Fires a publish webhook so the social team can schedule cross-posts.
 * Never throws — a misconfigured or unreachable webhook must never block
 * a blog publish.
 */
@Injectable()
export class BlogWebhookService {
  private readonly logger = new Logger(BlogWebhookService.name);

  async firePublishWebhook(payload: {
    postId: string;
    slug: string;
    title: string;
    siteId: string;
    publishedAt: string;
    url: string;
  }): Promise<void> {
    const webhookUrl = process.env.BLOG_PUBLISH_WEBHOOK_URL;
    if (!webhookUrl) {
      this.logger.log(
        'BLOG_PUBLISH_WEBHOOK_URL not configured — skipping publish webhook',
      );
      return;
    }

    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'blog.post.published',
          ...payload,
        }),
      });
      this.logger.log(`Publish webhook fired for post ${payload.postId}`);
    } catch (error) {
      // Never break the publish flow because of a webhook failure
      this.logger.error(
        `Publish webhook failed for post ${payload.postId}: ${error?.message || error}`,
      );
    }
  }
}
