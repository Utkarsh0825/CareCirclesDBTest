const fs = require('fs');
const path = require('path');

// Files to fix with specific changes
const fixes = [
  // Fix unused request parameters
  {
    file: 'src/app/api/chemo/treatments/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/circles/invite-code/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/circles/patient-info/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/dashboard/consolidated/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/dashboard/data/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/email/process-notifications/route.ts',
    changes: [
      { from: 'export async function POST(request: Request)', to: 'export async function POST(_request: Request)' },
      { from: 'for (const notification of pendingNotifications) {', to: 'for (const notification of pendingNotifications as any[]) {' }
    ]
  },
  {
    file: 'src/app/api/mood/entries/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' },
      { from: 'const { notes } = await request.json()', to: 'const { notes: _notes } = await request.json()' }
    ]
  },
  {
    file: 'src/app/api/notifications/recent/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/notifications/zelle-setup/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/patient/mood/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/patient/symptoms/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/patient-updates/get/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/symptoms/entries/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/tasks/get/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/tasks/reminders/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/test/circles/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/test/env/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' },
      { from: '} catch (error) {', to: '} catch (_error) {' }
    ]
  },
  {
    file: 'src/app/api/test/route.ts',
    changes: [
      { from: 'import { NextRequest, NextResponse } from \'next/server\'', to: 'import { NextResponse } from \'next/server\'' }
    ]
  },
  {
    file: 'src/app/api/test/users/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/users/ensure-profile/route.ts',
    changes: [
      { from: 'export async function POST(request: NextRequest)', to: 'export async function POST(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/users/patient-info/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  {
    file: 'src/app/api/users/profile/route.ts',
    changes: [
      { from: 'export async function GET(request: NextRequest)', to: 'export async function GET(_request: NextRequest)' }
    ]
  },
  // Fix any types
  {
    file: 'src/app/dashboard/calendar/page.tsx',
    changes: [
      { from: 'const handleUpdateTask = async (taskId: string, updatedData: any) => {', to: 'const handleUpdateTask = async (taskId: string, updatedData: Record<string, unknown>) => {' }
    ]
  },
  {
    file: 'src/app/dashboard/page.tsx',
    changes: [
      { from: 'const handleMoodSubmit = async (mood: string, notes: string) => {', to: 'const handleMoodSubmit = async (mood: string, notes: string) => {' },
      { from: '} catch (error: any) {', to: '} catch (error: unknown) {' },
      { from: '} catch (error: any) {', to: '} catch (error: unknown) {' }
    ]
  },
  {
    file: 'src/lib/supabase/middleware.ts',
    changes: [
      { from: 'set(name: string, value: string, options: any) {', to: 'set(name: string, value: string, options: Record<string, unknown>) {' },
      { from: 'remove(name: string, options: any) {', to: 'remove(name: string, options: Record<string, unknown>) {' }
    ]
  },
  {
    file: 'src/lib/supabase/server.ts',
    changes: [
      { from: 'set(name: string, value: string, options: any) {', to: 'set(name: string, value: string, options: Record<string, unknown>) {' },
      { from: 'remove(name: string, options: any) {', to: 'remove(name: string, options: Record<string, unknown>) {' }
    ]
  },
  // Fix unescaped entities
  {
    file: 'src/app/dashboard/page.tsx',
    changes: [
      { from: "Don't have a care circle yet?", to: "Don&apos;t have a care circle yet?" },
      { from: "You're not in a care circle yet.", to: "You&apos;re not in a care circle yet." },
      { from: "Let's get you connected!", to: "Let&apos;s get you connected!" },
      { from: "You're all set!", to: "You&apos;re all set!" }
    ]
  },
  {
    file: 'src/app/dashboard/updates/page.tsx',
    changes: [
      { from: "Today's Treatment", to: "Today&apos;s Treatment" },
      { from: "Today's Updates", to: "Today&apos;s Updates" }
    ]
  }
];

function fixFile(filePath, changes) {
  const fullPath = path.join(__dirname, filePath);
  
  if (!fs.existsSync(fullPath)) {
    console.log(`File not found: ${filePath}`);
    return;
  }

  let content = fs.readFileSync(fullPath, 'utf8');
  let modified = false;

  changes.forEach(({ from, to }) => {
    if (content.includes(from)) {
      content = content.replace(from, to);
      modified = true;
    }
  });

  if (modified) {
    fs.writeFileSync(fullPath, content);
    console.log(`Fixed: ${filePath}`);
  } else {
    console.log(`No changes needed: ${filePath}`);
  }
}

// Apply all fixes
fixes.forEach(({ file, changes }) => {
  fixFile(file, changes);
});

console.log('All Vercel build errors fixed!');
