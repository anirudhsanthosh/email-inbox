'use client';

/**
 * Component to display a list of email messages
 */

import { EmailMessage } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface MessageListProps {
  messages: EmailMessage[];
  onSelectMessage: (message: EmailMessage) => void;
  loading?: boolean;
  selectedMessageId?: string;
}

export default function MessageList({
  messages,
  onSelectMessage,
  loading,
  selectedMessageId,
}: MessageListProps) {
  if (loading) {
    return (
      <div className="p-4 text-center text-muted-foreground">Loading messages...</div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="p-4 text-center text-muted-foreground">No messages found.</div>
    );
  }

  return (
    <div className="space-y-1">
      {messages.map((message) => {
        const isSelected = message.id === selectedMessageId;
        return (
          <Card
            key={message.id}
            onClick={() => onSelectMessage(message)}
            className={cn(`cursor-pointer transition-colors p-2 gap-2 bg-accent/220 hover:bg-accent/50`,  message.unread && 'bg-accent/80', isSelected && 'bg-primary/10 border-primary hover:bg-primary/20')}
          >
            <CardContent className="p-2">
              <div className="text-[9px] text-muted-foreground/70 mb-0.5 truncate">
                {message.accountEmail}
              </div>
              <div className="flex items-start justify-between mb-1">
                <div className={`font-medium text-xs ${isSelected ? 'font-semibold' : ''} truncate flex-1`}>
                  {message.from}
                </div>
                <div className="text-[10px] text-muted-foreground ml-2 whitespace-nowrap">
                  {new Date(message.date).toLocaleString(undefined, { 
                    month: 'short', 
                    day: 'numeric', 
                    hour: '2-digit', 
                    minute: '2-digit' 
                  })}
                </div>
              </div>
              <div className={`mb-1 text-xs ${isSelected ? 'font-semibold' : 'font-medium'} line-clamp-1`}>
                {message.subject}
              </div>
              <div className="text-[11px] text-muted-foreground line-clamp-1">
                {message.snippet}
              </div>
              {/* {message.unread && (
                <div className="mt-1">
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Unread</Badge>
                </div>
              )} */}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

