import nodemailer from 'nodemailer';
import { logger } from './logger';
import { storage } from './storage';
import type { Task, User } from '@shared/schema';

interface EmailJob {
  to: string;
  subject: string;
  html: string;
  retries: number;
}

const emailQueue: EmailJob[] = [];
let isProcessing = false;

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 5000;

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  
  if (!host || !user || !pass) {
    return null;
  }
  
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

async function processQueue() {
  if (isProcessing || emailQueue.length === 0) return;
  
  isProcessing = true;
  const transporter = getTransporter();
  
  if (!transporter) {
    logger.warn('EMAIL', 'processQueue', 'SMTP_NOT_CONFIGURED', 'SMTP credentials not configured, skipping email delivery');
    emailQueue.length = 0;
    isProcessing = false;
    return;
  }
  
  while (emailQueue.length > 0) {
    const job = emailQueue.shift()!;
    
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: job.to,
        subject: job.subject,
        html: job.html,
      });
      logger.info('EMAIL', 'send', 'SUCCESS', 'Email sent', { to: job.to, subject: job.subject });
    } catch (error: any) {
      logger.error('EMAIL', 'send', 'FAILED', 'Email sending failed', error, { to: job.to, retries: job.retries });
      
      if (job.retries < MAX_RETRIES) {
        job.retries++;
        setTimeout(() => {
          emailQueue.push(job);
          processQueue();
        }, RETRY_DELAY_MS * job.retries);
      }
    }
  }
  
  isProcessing = false;
}

function queueEmail(to: string, subject: string, html: string) {
  emailQueue.push({ to, subject, html, retries: 0 });
  setImmediate(() => processQueue());
}

export async function notifyWatchers(
  taskId: number,
  eventType: string,
  oldValue: string | null,
  newValue: string | null,
  changedByUserId: number
) {
  try {
    const task = await storage.getTask(taskId);
    if (!task) return;
    
    const watchers = await storage.getTaskWatchers(taskId);
    const changedByUser = await storage.getUser(changedByUserId);
    
    const watchersToNotify = watchers.filter(w => w.userId !== changedByUserId);
    
    if (watchersToNotify.length === 0) return;
    
    const eventDescriptions: Record<string, string> = {
      'status_changed': `Status changed from "${oldValue || 'None'}" to "${newValue}"`,
      'priority_changed': `Priority changed from "${oldValue || 'None'}" to "${newValue}"`,
      'description_changed': 'Description was updated',
      'comment_added': 'A new comment was added',
      'assigned_to_changed': `Assignment changed from "${oldValue || 'Unassigned'}" to "${newValue || 'Unassigned'}"`,
    };
    
    const changeDescription = eventDescriptions[eventType] || `${eventType}: ${oldValue} → ${newValue}`;
    const changedByName = changedByUser?.fullName || changedByUser?.email || 'Unknown user';
    
    const taskLink = `${process.env.APP_URL || 'http://localhost:5000'}/tasks?taskId=${taskId}`;
    
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">[Task Updated] ${task.taskDescription.substring(0, 50)}${task.taskDescription.length > 50 ? '...' : ''}</h2>
        <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 10px 0;"><strong>What changed:</strong> ${changeDescription}</p>
          <p style="margin: 0 0 10px 0;"><strong>Changed by:</strong> ${changedByName}</p>
          <p style="margin: 0;"><strong>Task:</strong> ${task.taskDescription}</p>
        </div>
        <a href="${taskLink}" style="display: inline-block; background: #3b82f6; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Task</a>
        <p style="color: #666; font-size: 12px; margin-top: 20px;">You're receiving this because you're watching this task.</p>
      </div>
    `;
    
    for (const watcher of watchersToNotify) {
      queueEmail(
        watcher.user.email,
        `[Task Updated] ${task.taskDescription.substring(0, 40)}${task.taskDescription.length > 40 ? '...' : ''}`,
        html
      );
    }
    
    logger.info('EMAIL', 'notifyWatchers', 'QUEUED', 'Notifications queued', { 
      taskId, 
      eventType, 
      watcherCount: watchersToNotify.length 
    });
  } catch (error) {
    logger.error('EMAIL', 'notifyWatchers', 'ERROR', 'Failed to queue notifications', error);
  }
}
