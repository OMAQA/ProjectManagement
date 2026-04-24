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
  changes: { eventType: string; oldValue: string | null; newValue: string | null }[],
  changedByUserId: number
) {
  try {
    const task = await storage.getTask(taskId);
    if (!task) return;
    
    const watchers = await storage.getTaskWatchers(taskId);
    const changedByUser = await storage.getUser(changedByUserId);
    
    const watchersToNotify = watchers.filter(w => w.userId !== changedByUserId);
    
    if (watchersToNotify.length === 0) return;
    
    const changedByName = changedByUser?.fullName || changedByUser?.email || 'Unknown user';
    const taskLink = `${process.env.APP_URL || 'http://localhost:5000'}/tasks?taskId=${taskId}`;
    
    let changesHtml = '';
    
    for (const change of changes) {
      const { eventType, oldValue, newValue } = change;
      let line = '';
      if (eventType === 'status_changed') {
         line = `<strong>Status:</strong> <span style="color:#666">${oldValue || 'None'}</span> &rarr; <span style="color:#000;font-weight:bold">${newValue}</span>`;
      } else if (eventType === 'priority_changed') {
         line = `<strong>Priority:</strong> <span style="color:#666">${oldValue || 'None'}</span> &rarr; <span style="color:#000;font-weight:bold">${newValue}</span>`;
      } else if (eventType === 'description_changed') {
         line = `<strong>Description:</strong> <span style="color:#666">Updated</span>`;
      } else if (eventType === 'comment_added') {
         line = `<strong>New Comment:</strong> <span style="font-style:italic">"${newValue}"</span>`;
      } else if (eventType === 'assigned_to_changed') {
         line = `<strong>Assigned To:</strong> <span style="color:#666">${oldValue || 'Unassigned'}</span> &rarr; <span style="color:#000;font-weight:bold">${newValue || 'Unassigned'}</span>`;
      } else {
         line = `<strong>${eventType}:</strong> ${oldValue} &rarr; ${newValue}`;
      }
      changesHtml += `<li style="margin-bottom: 8px; line-height: 1.4;">${line}</li>`;
    }

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; background-color: #ffffff;">
        <div style="background-color: #3b82f6; color: #ffffff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px; font-weight: 600;">Task Updated: #${taskId}</h2>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px 0; font-size: 15px; color: #374151;">
            <strong>${changedByName}</strong> updated a task you are watching.
          </p>
          
          <div style="margin-bottom: 24px; padding-left: 14px; border-left: 3px solid #e5e7eb;">
            <p style="margin: 0; font-size: 15px; color: #4b5563; font-style: italic;">
              <strong>Task Description:</strong> ${task.taskDescription.length > 200 ? task.taskDescription.substring(0, 200) + '...' : task.taskDescription}
            </p>
          </div>
          
          <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 16px; margin-bottom: 24px;">
            <p style="margin: 0 0 12px 0; font-size: 14px; font-weight: 600; color: #111827;">Changes Made:</p>
            <ul style="margin: 0; padding-left: 20px; font-size: 14px; color: #4b5563;">
              ${changesHtml}
            </ul>
          </div>
          
          <a href="${taskLink}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 500;">View in Application</a>
        </div>
        <div style="background-color: #f3f4f6; padding: 16px 24px; border-top: 1px solid #e5e7eb;">
          <p style="margin: 0; font-size: 12px; color: #6b7280;">
            You are receiving this email because you are watching this task.
          </p>
        </div>
      </div>
    `;
    
    // Generate an appropriate subject based on changes
    let shortSubject = `[Task #${taskId} Updated] `;
    if (changes.length === 1 && changes[0].eventType === 'comment_added') {
       shortSubject = `[New Comment on Task #${taskId}] `;
    }

    const taskDescSnippet = task.taskDescription.length > 40 ? task.taskDescription.substring(0, 40) + '...' : task.taskDescription;
    
    for (const watcher of watchersToNotify) {
      queueEmail(
        watcher.user.email,
        shortSubject + taskDescSnippet,
        html
      );
    }
    
    logger.info('EMAIL', 'notifyWatchers', 'QUEUED', 'Notifications queued', { 
      taskId, 
      changesCount: changes.length, 
      watcherCount: watchersToNotify.length 
    });
  } catch (error) {
    logger.error('EMAIL', 'notifyWatchers', 'ERROR', 'Failed to queue notifications', error);
  }
}

export async function notifyAssignee(
  taskId: number,
  assignerUserId: number,
  assigneeEmail: string
) {
  try {
    const task = await storage.getTask(taskId);
    if (!task) return;
    
    let assignerName = 'Someone';
    if (assignerUserId) {
      const assigner = await storage.getUser(assignerUserId);
      if (assigner) {
        assignerName = assigner.fullName || assigner.email;
      }
    }
    
    const taskLink = `${process.env.APP_URL || 'http://localhost:5000'}/tasks?taskId=${taskId}`;
    const taskDescSnippet = task.taskDescription.length > 200 ? task.taskDescription.substring(0, 200) + '...' : task.taskDescription;
    const shortDescSnippet = task.taskDescription.length > 40 ? task.taskDescription.substring(0, 40) + '...' : task.taskDescription;
    
    const html = \`
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; background-color: #ffffff;">
        <div style="background-color: #10b981; color: #ffffff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px; font-weight: 600;">You have been assigned to Task #\${taskId}</h2>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px 0; font-size: 15px; color: #374151;">
            <strong>\${assignerName}</strong> assigned you to a task.
          </p>
          
          <div style="margin-bottom: 24px; padding-left: 14px; border-left: 3px solid #e5e7eb;">
            <p style="margin: 0; font-size: 15px; color: #4b5563; font-style: italic;">
              <strong>Task Description:</strong> \${taskDescSnippet}
            </p>
          </div>
          
          <a href="\${taskLink}" style="display: inline-block; background-color: #10b981; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 500;">View in Application</a>
        </div>
        <div style="background-color: #f3f4f6; padding: 16px 24px; border-top: 1px solid #e5e7eb;">
          <p style="margin: 0; font-size: 12px; color: #6b7280;">
            You are receiving this email because you were assigned to this task.
          </p>
        </div>
      </div>
    \`;
    
    const subject = \`[Assigned] Task #\${taskId}: \${shortDescSnippet}\`;
    
    queueEmail(assigneeEmail, subject, html);
    
    logger.info('EMAIL', 'notifyAssignee', 'QUEUED', 'Assignment notification queued', { 
      taskId, 
      assigneeEmail 
    });
  } catch (error) {
    logger.error('EMAIL', 'notifyAssignee', 'ERROR', 'Failed to queue assignment notification', error);
  }
}

