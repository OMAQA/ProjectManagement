import ldapjs from 'ldapjs';

const LDAP_IP = '192.168.43.25';
const LDAP_PORT = 389;
const LDAPS_PORT = 636;
const BASE_DN = 'DC=omaemirates,DC=com';
const LDAP_URL = `ldap://${LDAP_IP}:${LDAP_PORT}`;
const LDAPS_URL = `ldaps://${LDAP_IP}:${LDAPS_PORT}`;

interface TestResult {
  method: string;
  dn: string;
  url: string;
  success: boolean;
  error?: string;
  userInfo?: any;
}

async function testDirectBind(url: string, dn: string, password: string): Promise<TestResult> {
  const result: TestResult = {
    method: 'Direct Bind',
    dn,
    url,
    success: false,
  };

  return new Promise((resolve) => {
    const client = ldapjs.createClient({
      url,
      timeout: 5000,
      connectTimeout: 5000,
      tlsOptions: url.startsWith('ldaps') ? { rejectUnauthorized: false } : undefined,
    });

    client.on('error', (err: any) => {
      result.error = err.message;
      client.destroy();
      resolve(result);
    });

    client.on('connect', () => {
      client.bind(dn, password, (err) => {
        if (err) {
          result.error = err.message;
          client.destroy();
          resolve(result);
          return;
        }

        result.success = true;

        try {
          const searchOptions: ldapjs.SearchOptions = {
            filter: '(objectClass=*)',
            scope: 'base',
            attributes: ['*'], // Fetch all attributes
          };

          client.search(dn, searchOptions, (searchErr, res) => {
            if (searchErr) {
              result.error = `Search failed: ${searchErr.message}`;
              client.unbind();
              resolve(result);
              return;
            }

            let hasEntry = false;
            res.on('searchEntry', (entry: any) => {
              hasEntry = true;
              const attrs: any = {};
              entry.attributes.forEach((attr: any) => {
                const values = attr.values || attr.vals || [];
                // Store as single value if array has one element, otherwise keep as array
                attrs[attr.type] = values.length === 1 ? values[0] : values;
              });
              // Also capture the full DN from the entry
              attrs.distinguishedName = entry.dn.toString();
              result.userInfo = attrs;
            });

            res.on('error', (err: any) => {
              result.error = `Search error: ${err.message}`;
              client.unbind();
              resolve(result);
            });

            res.on('end', () => {
              if (!hasEntry) {
                result.error = 'No user information retrieved';
              }
              client.unbind();
              resolve(result);
            });
          });
        } catch (error: any) {
          result.error = error.message;
          client.unbind();
          resolve(result);
        }
      });
    });

    setTimeout(() => {
      if (!result.success && !result.error) {
        result.error = 'Connection timeout';
        client.destroy();
        resolve(result);
      }
    }, 10000);
  });
}

async function testSearchThenBind(email: string, password: string): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const urls = [LDAP_URL, LDAPS_URL];

  for (const url of urls) {
    const result: TestResult = {
      method: 'Search-Then-Bind',
      dn: `Search for: ${email}`,
      url,
      success: false,
    };

    const client = ldapjs.createClient({
      url,
      timeout: 5000,
      connectTimeout: 5000,
      tlsOptions: url.startsWith('ldaps') ? { rejectUnauthorized: false } : undefined,
    });

    try {
      await new Promise<void>((resolve, reject) => {
        client.on('error', reject);
        client.on('connect', resolve);
        
        setTimeout(() => reject(new Error('Connection timeout')), 5000);
      });

      const searchFilters = [
        `(&(objectClass=user)(userPrincipalName=${email}))`,
        `(&(objectClass=user)(mail=${email}))`,
        `(&(objectClass=user)(sAMAccountName=${email.split('@')[0]}))`,
      ];

      for (const filter of searchFilters) {
        try {
          const userDN = await new Promise<string>((resolve, reject) => {
            client.search(BASE_DN, {
              filter,
              scope: 'sub',
              attributes: ['dn', 'cn', 'displayName', 'mail', 'userPrincipalName', 'sAMAccountName'],
            }, (err, res) => {
              if (err) {
                reject(err);
                return;
              }

              let found = false;
              res.on('searchEntry', (entry: any) => {
                if (!found) {
                  found = true;
                  resolve(entry.dn.toString());
                }
              });

              res.on('error', reject);
              res.on('end', () => {
                if (!found) reject(new Error('User not found'));
              });
            });
          });

          const bindResult = await testDirectBind(url, userDN, password);
          if (bindResult.success) {
            result.success = true;
            result.dn = userDN;
            result.userInfo = bindResult.userInfo;
            break;
          }
        } catch (error: any) {
          continue;
        }
      }

      client.destroy();
    } catch (error: any) {
      result.error = error.message;
      client.destroy();
    }

    results.push(result);
  }

  return results;
}

function displayUserInfo(userInfo: any, indent: string = '   ') {
  if (!userInfo) {
    console.log(`${indent}⚠️  No user information retrieved`);
    return;
  }

  console.log(`${indent}📋 ALL RETRIEVED USER ATTRIBUTES:`);
  console.log(`${indent}${'─'.repeat(60)}`);
  
  // Sort attributes alphabetically for better readability
  const sortedKeys = Object.keys(userInfo).sort();
  
  for (const key of sortedKeys) {
    const value = userInfo[key];
    if (Array.isArray(value)) {
      if (value.length > 0) {
        console.log(`${indent}${key.padEnd(25)}: [${value.length} items]`);
        value.forEach((item, idx) => {
          console.log(`${indent}  [${idx + 1}] ${item}`);
        });
      } else {
        console.log(`${indent}${key.padEnd(25)}: (empty array)`);
      }
    } else if (value === null || value === undefined) {
      console.log(`${indent}${key.padEnd(25)}: (null/undefined)`);
    } else if (typeof value === 'object') {
      console.log(`${indent}${key.padEnd(25)}: [Object]`);
      console.log(`${indent}  ${JSON.stringify(value, null, 2).replace(/\n/g, `\n${indent}  `)}`);
    } else {
      // Truncate very long values
      const displayValue = String(value).length > 80 
        ? String(value).substring(0, 77) + '...' 
        : String(value);
      console.log(`${indent}${key.padEnd(25)}: ${displayValue}`);
    }
  }
  
  console.log(`${indent}${'─'.repeat(60)}`);
  
  // Highlight important attributes for fullName selection
  console.log(`\n${indent}💡 RECOMMENDED FULL NAME CANDIDATES (in priority order):`);
  if (userInfo.displayName) {
    console.log(`${indent}   1. displayName: "${userInfo.displayName}" ✅`);
  } else if (userInfo.cn) {
    console.log(`${indent}   2. cn: "${userInfo.cn}" ✅`);
  } else if (userInfo.givenName && userInfo.sn) {
    const fullName = `${userInfo.givenName} ${userInfo.sn}`;
    console.log(`${indent}   3. givenName + sn: "${fullName}" ✅`);
  } else if (userInfo.givenName) {
    console.log(`${indent}   4. givenName: "${userInfo.givenName}" (partial)`);
  } else if (userInfo.sn) {
    console.log(`${indent}   5. sn: "${userInfo.sn}" (partial)`);
  } else {
    console.log(`${indent}   ⚠️  No suitable fullName attribute found. Consider using email.`);
  }
}

async function testAuthentication() {
  const args = process.argv.slice(2);
  
  if (args.length < 2) {
    console.log('\n❌ Usage: npm run ldap:test-auth <email> <password>');
    console.log('Example: npm run ldap:test-auth user@omaemirates.com password123\n');
    process.exit(1);
  }

  const email = args[0];
  const password = args[1];

  console.log(`\n🔐 Testing LDAP Authentication`);
  console.log(`Email: ${email}`);
  console.log(`Base DN: ${BASE_DN}\n`);
  console.log('='.repeat(70));

  const username = email.split('@')[0];
  const domain = email.split('@')[1] || 'omaemirates.com';

  console.log('\n📋 Testing Direct Bind Methods:');
  console.log('='.repeat(70));

  const directBindTests = [
    { name: 'userPrincipalName', dn: email, url: LDAP_URL },
    { name: 'userPrincipalName (LDAPS)', dn: email, url: LDAPS_URL },
    { name: 'CN=Users pattern', dn: `CN=${username},CN=Users,${BASE_DN}`, url: LDAP_URL },
    { name: 'CN=Users pattern (LDAPS)', dn: `CN=${username},CN=Users,${BASE_DN}`, url: LDAPS_URL },
    { name: 'mail attribute pattern', dn: `mail=${email},${BASE_DN}`, url: LDAP_URL },
    { name: 'mail attribute pattern (LDAPS)', dn: `mail=${email},${BASE_DN}`, url: LDAPS_URL },
    { name: 'UPN format', dn: `userPrincipalName=${email}`, url: LDAP_URL },
    { name: 'UPN format (LDAPS)', dn: `userPrincipalName=${email}`, url: LDAPS_URL },
  ];

  const directBindResults: TestResult[] = [];
  
  for (const test of directBindTests) {
    console.log(`\n🔍 Testing: ${test.name}`);
    console.log(`   DN: ${test.dn}`);
    const result = await testDirectBind(test.url, test.dn, password);
    directBindResults.push(result);
    
    if (result.success) {
      console.log(`   ✅ SUCCESS!`);
      if (result.userInfo) {
        console.log(`\n`);
        displayUserInfo(result.userInfo);
        console.log(``);
      } else {
        console.log(`   ⚠️  Bind succeeded but no user information retrieved`);
      }
    } else {
      console.log(`   ❌ Failed: ${result.error || 'Unknown error'}`);
    }
  }

  console.log('\n' + '='.repeat(70));
  console.log('\n📋 Testing Search-Then-Bind Method:');
  console.log('='.repeat(70));
  console.log(`\n⚠️  Note: Search-Then-Bind requires a service account.`);
  console.log(`   This test assumes anonymous bind works for searching (may not work).\n`);

  try {
    const searchResults = await testSearchThenBind(email, password);
    searchResults.forEach(result => {
      console.log(`\n🔍 Testing: ${result.url}`);
      if (result.success) {
        console.log(`   ✅ SUCCESS!`);
        console.log(`   Found DN: ${result.dn}`);
      } else {
        console.log(`   ❌ Failed: ${result.error || 'Unknown error'}`);
      }
    });
  } catch (error: any) {
    console.log(`   ⚠️  Search-Then-Bind test skipped: ${error.message}`);
  }

  console.log('\n' + '='.repeat(70));
  console.log('\n📊 Summary:');
  console.log('='.repeat(70));

  const successful = directBindResults.filter(r => r.success);
  
  if (successful.length === 0) {
    console.log('\n❌ No successful authentication methods found.');
    console.log('\n💡 Troubleshooting:');
    console.log('1. Verify credentials are correct');
    console.log('2. Check if the user account exists in AD');
    console.log('3. Verify the user DN format matches your AD structure');
    console.log('4. Check if anonymous binds are allowed (for search-then-bind)');
  } else {
    console.log(`\n✅ Found ${successful.length} working authentication method(s):\n`);
    
    // Use the first successful result for detailed display
    const firstSuccess = successful[0];
    console.log(`🎯 RECOMMENDED CONFIGURATION (using first successful method):`);
    console.log(`   URL: ${firstSuccess.url}`);
    console.log(`   DN Pattern: ${firstSuccess.dn}`);
    console.log(`   Method: Direct Bind`);
    
    if (firstSuccess.userInfo) {
      console.log(`\n   Total Attributes Retrieved: ${Object.keys(firstSuccess.userInfo).length}`);
      console.log(`   Attribute Names: ${Object.keys(firstSuccess.userInfo).join(', ')}`);
      
      console.log(`\n   📋 DETAILED USER INFORMATION:`);
      displayUserInfo(firstSuccess.userInfo, '      ');
    }
    
    if (successful.length > 1) {
      console.log(`\n   ℹ️  Note: ${successful.length - 1} other method(s) also succeeded:`);
      successful.slice(1).forEach((result, index) => {
        console.log(`      ${index + 2}. ${result.url} - ${result.dn}`);
      });
    }
    
    console.log('');
  }
}

testAuthentication().catch(console.error);
