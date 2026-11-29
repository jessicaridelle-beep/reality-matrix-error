using UnityEngine;
using UnityEngine.AI;
[RequireComponent(typeof(NavMeshAgent))]
public class CitizenAgent:MonoBehaviour{
 public RealityWorld world; public Transform home,workplace,cafe,park;
 public string citizenName="Citizen",occupation="Engineer",activity="Idle";
 public CitizenAgent spouse,employer,child; public bool infant,owner;
 public float energy=90,hunger=10,social=70,money=50,care=90;
 public float wake=7,shift=9,endShift=17,bed=22;
 NavMeshAgent agent; Transform target; float nextDecision,stuck; Vector3 previous;
 void Awake(){agent=GetComponent<NavMeshAgent>();}
 void Start(){var rng=new System.Random(gameObject.name.GetHashCode());wake=6+(float)rng.NextDouble()*3;shift=wake+1;endShift=shift+7+(float)rng.NextDouble()*2;bed=21+(float)rng.NextDouble()*3;nextDecision=Time.time+(float)rng.NextDouble()*3;energy=65+rng.Next(35);hunger=rng.Next(50);social=50+rng.Next(50);if(infant){agent.enabled=false;transform.localScale=Vector3.one*.38f;}}
 void Update(){if(!world||infant)return;if(!agent.isOnNavMesh){if(NavMesh.SamplePosition(transform.position,out NavMeshHit hit,5,NavMesh.AllAreas))agent.Warp(hit.position);else return;}
 float dt=Time.deltaTime*world.timeSpeed;hunger=Mathf.Clamp(hunger+dt*.08f,0,100);energy=Mathf.Clamp(energy-dt*.05f,0,100);social=Mathf.Clamp(social-dt*.03f,0,100);
 bool arrived=target&&!agent.pathPending&&agent.hasPath&&agent.remainingDistance<=agent.stoppingDistance+.5f; arrived|=target&&Vector3.Distance(transform.position,target.position)<1.5f;
 if(child)child.care=Mathf.Max(0,child.care-dt*.04f);
 if(arrived){if(activity=="Sleeping")energy=Mathf.Min(100,energy+dt*.8f);if(activity=="Eating")hunger=Mathf.Max(0,hunger-dt*1.5f);if(activity=="Working"){money+=dt*.15f;if(employer&&employer!=this)employer.money+=dt*.05f;}if(activity=="Family time"||activity=="Socializing"){social=Mathf.Min(100,social+dt*.5f);if(child)child.care=Mathf.Min(100,child.care+dt);}}
 if(agent.hasPath&&!arrived&&!agent.pathPending&&agent.velocity.sqrMagnitude<.01f)stuck+=Time.deltaTime;else stuck=0;
 if(stuck>4){target=null;agent.ResetPath();nextDecision=0;stuck=0;}
 if(Time.time<nextDecision)return;nextDecision=Time.time+2+Random.Range(0f,2f);float h=world.hours;
 if(energy<22||h>=bed||h<wake)Choose("Sleeping",home);else if(child&&child.care<45)Choose("Family time",home);else if(hunger>65)Choose("Eating",cafe);else if(h>=shift&&h<endShift)Choose("Working",workplace);else if(spouse&&social<65)Choose("Family time",home);else if(social<70)Choose("Socializing",park);else Choose("Relaxing",home);}
 void Choose(string state,Transform destination){if(!destination||!agent.isOnNavMesh)return;if(target==destination&&activity==state&&(agent.hasPath||Vector3.Distance(transform.position,destination.position)<1.5f))return;if(!NavMesh.SamplePosition(destination.position,out NavMeshHit hit,4,agent.areaMask))return;var path=new NavMeshPath();if(!agent.CalculatePath(hit.position,path)||path.status!=NavMeshPathStatus.PathComplete)return;target=destination;activity=state;agent.SetPath(path);}
}