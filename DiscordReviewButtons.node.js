class DiscordReviewButtons {
  description = {
    displayName: 'Discord Review Buttons', name: 'discordReviewButtons', group: ['transform'], icon: 'node:chat-trigger',
    version: 1, defaults: { name: 'Enable Discord review buttons', color: '#5865F2' },
    description: 'Attach in-chat approval buttons to a private review message',
    inputs: ['main'], outputs: ['main'],
    properties: [
      { displayName: 'Review Message ID', name: 'messageId', type: 'string', default: '={{ $json.id }}', required: true },
      { displayName: 'Wait Callback', name: 'resumeUrl', type: 'string', default: '={{ $execution.resumeUrl }}', required: true },
    ],
  };
  async execute() {
    const items = this.getInputData();
    for (let i = 0; i < items.length; i++) {
      await this.helpers.httpRequest({
        method: 'POST', url: 'http://discord-relay:8787/buttons', json: true,
        body: { messageId: this.getNodeParameter('messageId', i), resumeUrl: this.getNodeParameter('resumeUrl', i) },
        timeout: 15000,
      });
    }
    return [items];
  }
}
module.exports = { DiscordReviewButtons };

