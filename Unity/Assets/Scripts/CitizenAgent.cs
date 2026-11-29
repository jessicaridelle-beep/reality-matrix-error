using UnityEngine;
using UnityEngine.AI;
[RequireComponent(typeof(NavMeshAgent))]
public class CitizenAgent : MonoBehaviour {
 public RealityWorld world;
 public Transform home, workplace, cafe, park;
 public string citizenName="Citizen", occupation="Engineer";
 public float energy=90,hunger=10,social=70,money=50;
 public string activity="Idle";
 NavMeshAgent agent; Transform target; float nextDecision;
 void Awake(){agent=GetComponent<NavMeshAgent>();}
 void Update(){if(!world||!agent.isOnNavMesh)return;float dt=Time.deltaTime*world.timeSpeed;hunger=Mathf.Clamp(hunger+dt*.08f,0,100);energy=Mathf.Clamp(energy-dt*.05f,0,100);social=Mathf.Clamp(social-dt*.03f,0,100);
 bool arrived=target&&!agent.pathPending&&agent.remainingDistance<=agent.stoppingDistance+.3f;
 if(arrived){if(activity=="Sleeping")energy=Mathf.Min(100,energy+dt*.8f);if(activity=="Eating")hunger=Mathf.Max(0,hunger-dt*1.5f);if(activity=="Working")money+=dt*.15f;if(activity=="Socializing")social=Mathf.Min(100,social+dt*.5f);}
 if(Time.time<nextDecision)return;nextDecision=Time.time+3;float h=world.hours;
 if(energy<25||h>=22||h<6)Choose("Sleeping",home);else if(hunger>65)Choose("Eating",cafe);else if(h>=9&&h<17)Choose("Working",workplace);else if(social<65)Choose("Socializing",park);else Choose("Relaxing",home);}
 void Choose(string state,Transform destination){if(!destination||!agent.isOnNavMesh)return;if(target==destination&&activity==state)return;target=destination;activity=state;agent.SetDestination(target.position);}
}
