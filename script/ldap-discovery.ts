import ldapjs from 'ldapjs';

const LDAP_IP = '192.168.43.25';
const TEST_PORTS = [389, 636];
const PROTOCOLS = ['ldap://', 'ldaps://'];

interface DiscoveryResult {
  protocol: string;
  port: number;
  url: string;
  connected: boolean;
  error?: string;
  serverType?: 'AD' | 'OpenLDAP' | 'Unknown';
  baseDN?: string;
  rootDSE?: any;
}

async function testConnection(protocol: string, port: number): Promise<DiscoveryResult> {
  const url = `${protocol}${LDAP_IP}:${port}`;
  const result: DiscoveryResult = {
    protocol,
    port,
    url,
    connected: false,
  };

  return new Promise((resolve) => {
    const client = ldapjs.createClient({
      url,
      timeout: 5000,
      connectTimeout: 5000,
      tlsOptions: port === 636 ? { rejectUnauthorized: false } : undefined,
    });

    client.on('error', (err: any) => {
      result.error = err.message;
      client.destroy();
      resolve(result);
    });

    client.on('connect', async () => {
      result.connected = true;

      try {
        const searchBase = '';
        const searchOptions: ldapjs.SearchOptions = {
          filter: '(objectClass=*)',
          scope: 'base',
          attributes: ['*', '+'],
        };

        client.search(searchBase, searchOptions, (err, res) => {
          if (err) {
            result.error = err.message;
            client.destroy();
            resolve(result);
            return;
          }

          res.on('searchEntry', (entry: any) => {
            const attrs: any = {};
            entry.attributes.forEach((attr: any) => {
              const values = attr.values || attr.vals || [];
              attrs[attr.type] = values.length === 1 ? values[0] : values;
            });
            result.rootDSE = attrs;

            if (attrs.domainControllerFunctionality || attrs.dnsHostName) {
              result.serverType = 'AD';
              const rootDN = Array.isArray(attrs.rootDomainNamingContext) 
                ? attrs.rootDomainNamingContext[0] 
                : attrs.rootDomainNamingContext;
              const defaultDN = Array.isArray(attrs.defaultNamingContext)
                ? attrs.defaultNamingContext[0]
                : attrs.defaultNamingContext;
              result.baseDN = rootDN || defaultDN;
            } else if (attrs.namingContexts) {
              result.serverType = 'OpenLDAP';
              if (Array.isArray(attrs.namingContexts)) {
                result.baseDN = attrs.namingContexts[0];
              } else {
                result.baseDN = attrs.namingContexts;
              }
            } else {
              result.serverType = 'Unknown';
            }
          });

          res.on('error', (err: any) => {
            result.error = err.message;
          });

          res.on('end', () => {
            client.destroy();
            resolve(result);
          });
        });
      } catch (error: any) {
        result.error = error.message;
        client.destroy();
        resolve(result);
      }
    });

    setTimeout(() => {
      if (!result.connected) {
        result.error = 'Connection timeout';
        client.destroy();
        resolve(result);
      }
    }, 5000);
  });
}

async function discoverLDAPSettings() {
  console.log(`\n🔍 LDAP Discovery Tool`);
  console.log(`Testing IP: ${LDAP_IP}\n`);
  console.log('='.repeat(60));

  const results: DiscoveryResult[] = [];

  for (const protocol of PROTOCOLS) {
    for (const port of TEST_PORTS) {
      console.log(`\n📡 Testing: ${protocol}${LDAP_IP}:${port}`);
      const result = await testConnection(protocol, port);
      results.push(result);

      if (result.connected) {
        console.log(`✅ Connection successful!`);
        if (result.serverType) {
          console.log(`   Server Type: ${result.serverType}`);
        }
        if (result.baseDN) {
          console.log(`   Base DN: ${result.baseDN}`);
        }
        if (result.rootDSE) {
          console.log(`   Root DSE attributes found:`, Object.keys(result.rootDSE).join(', '));
        }
      } else {
        console.log(`❌ Connection failed: ${result.error || 'Unknown error'}`);
      }
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('\n📊 Summary:');
  console.log('='.repeat(60));

  const successful = results.filter(r => r.connected);
  
  if (successful.length === 0) {
    console.log('\n❌ No successful connections found.');
    console.log('\nTroubleshooting tips:');
    console.log('1. Verify the LDAP server is running and accessible');
    console.log('2. Check firewall rules allow connections on ports 389/636');
    console.log('3. Verify the IP address is correct');
    console.log('4. Try connecting from the same network');
    return;
  }

  successful.forEach((result, index) => {
    console.log(`\n✅ Connection ${index + 1}:`);
    console.log(`   URL: ${result.url}`);
    console.log(`   Server Type: ${result.serverType || 'Unknown'}`);
    console.log(`   Base DN: ${result.baseDN || 'Not detected'}`);
    
    if (result.rootDSE) {
      console.log(`\n   Root DSE Info:`);
      if (result.serverType === 'AD') {
        const rootDN = result.rootDSE.rootDomainNamingContext;
        const defaultDN = result.rootDSE.defaultNamingContext;
        const dnsHost = result.rootDSE.dnsHostName;
        const dcFunc = result.rootDSE.domainControllerFunctionality;
        
        const rootDNVal = Array.isArray(rootDN) ? rootDN[0] : rootDN;
        const defaultDNVal = Array.isArray(defaultDN) ? defaultDN[0] : defaultDN;
        const dnsHostVal = Array.isArray(dnsHost) ? dnsHost[0] : dnsHost;
        const dcFuncVal = Array.isArray(dcFunc) ? dcFunc[0] : dcFunc;
        
        console.log(`     - Domain (rootDomainNamingContext): ${rootDNVal || 'N/A'}`);
        console.log(`     - Domain (defaultNamingContext): ${defaultDNVal || 'N/A'}`);
        console.log(`     - DNS Hostname: ${dnsHostVal || 'N/A'}`);
        console.log(`     - Domain Controller Functionality: ${dcFuncVal || 'N/A'}`);
      } else if (result.serverType === 'OpenLDAP') {
        console.log(`     - Naming Contexts: ${Array.isArray(result.rootDSE.namingContexts) ? result.rootDSE.namingContexts.join(', ') : result.rootDSE.namingContexts || 'N/A'}`);
        console.log(`     - Vendor: ${result.rootDSE.vendorName?.[0] || 'N/A'}`);
        console.log(`     - Version: ${result.rootDSE.vendorVersion?.[0] || 'N/A'}`);
      }
    }
  });

  console.log('\n' + '='.repeat(60));
  console.log('\n💡 Next Steps:');
  console.log('1. Use one of the successful connection URLs above');
  console.log('2. For Base DN, use the detected value or provide the correct one');
  console.log('3. Determine authentication method (direct bind vs search-then-bind)');
  console.log('4. Identify which LDAP attribute stores user email/login identifier');
}

discoverLDAPSettings().catch(console.error);
